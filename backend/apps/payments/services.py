"""Domain services for Payment Methods, Transactions, secret encryption, and Order sync."""

from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
import uuid
from decimal import Decimal
from urllib.parse import urlparse

from django.conf import settings
from django.db import models, transaction
from django.utils import timezone

from apps.admin_auth.models import AdminRole
from apps.dashboard.models import ActivityActorType
from apps.dashboard.services import record_admin_activity
from apps.ecommerce.cache import invalidate_ecommerce_cache
from apps.payments.cache import invalidate_payments_cache
from apps.payments.models import (
    PaymentMethod,
    PaymentMethodMode,
    PaymentMethodType,
    PaymentTransaction,
    TransactionStatus,
)

SECRET_CONFIG_KEYS = {"secret", "secretKey", "clientSecret", "webhookSecret"}
SECRET_KEY_INDICATORS = ("secret", "token", "password", "private")

PUBLIC_CONFIG_KEYS = {
    "key",
    "publishableKey",
    "clientId",
    "webhookUrl",
    "paymentAction",
    "merchantVpa",
    "merchantName",
    "bankName",
    "accountName",
    "accountNumber",
    "ifscCode",
    "requirePhoneVerification",
}

STOREFRONT_SAFE_CONFIG_KEYS = {
    "key",
    "publishableKey",
    "clientId",
    "merchantVpa",
    "merchantName",
    "bankName",
    "accountName",
    "accountNumber",
    "ifscCode",
    "requirePhoneVerification",
}

ALLOWED_DATA_IMAGE_RE = re.compile(
    r"^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$",
    re.IGNORECASE,
)
MAX_DATA_IMAGE_LENGTH = 550_000


class PaymentsServiceError(Exception):
    """Domain error with explicit HTTP status code and machine-readable code."""

    def __init__(self, message: str, *, status_code: int = 400, code: str = "payments_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def _secret_key_material() -> bytes:
    raw = (getattr(settings, "SECRET_KEY", "") or "payments-fallback-key").encode("utf-8")
    return hashlib.sha256(b"cloth-ceiling:payments:secret-box:v1:" + raw).digest()


def encrypt_gateway_secret(plaintext: str) -> str:
    """Encrypt a gateway secret with authenticated stream cipher before storing in DB."""
    if not plaintext:
        return ""
    key = _secret_key_material()
    nonce = secrets.token_bytes(16)
    data = plaintext.encode("utf-8")
    stream = bytearray()
    counter = 0
    while len(stream) < len(data):
        block = hmac.new(key, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest()
        stream.extend(block)
        counter += 1
    ciphertext = bytes(a ^ b for a, b in zip(data, stream[: len(data)], strict=True))
    mac = hmac.new(key, b"v1" + nonce + ciphertext, hashlib.sha256).digest()
    token = base64.urlsafe_b64encode(nonce + mac + ciphertext).decode("ascii")
    return f"enc:v1:{token}"


def decrypt_gateway_secret(stored: str) -> str:
    """Decrypt a stored gateway secret for server-side provider integrations only."""
    if not stored or not stored.startswith("enc:v1:"):
        return ""
    try:
        raw = base64.urlsafe_b64decode(stored[7:].encode("ascii"))
    except Exception:
        return ""
    if len(raw) < 48:
        return ""
    nonce, mac, ciphertext = raw[:16], raw[16:48], raw[48:]
    key = _secret_key_material()
    expected_mac = hmac.new(key, b"v1" + nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(mac, expected_mac):
        return ""
    stream = bytearray()
    counter = 0
    while len(stream) < len(ciphertext):
        block = hmac.new(key, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest()
        stream.extend(block)
        counter += 1
    plaintext = bytes(a ^ b for a, b in zip(ciphertext, stream[: len(ciphertext)], strict=True))
    return plaintext.decode("utf-8", errors="replace")


def normalize_method_code(raw: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "_", str(raw or "").strip().lower()).strip("_")
    return (cleaned or "custom_method")[:64]


def validate_safe_http_url(url: str, *, field_label: str) -> str:
    cleaned = str(url or "").strip()
    if not cleaned:
        return ""
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise PaymentsServiceError(
            f"{field_label} must be a valid http:// or https:// URL.",
            status_code=422,
            code="invalid_url",
        )
    return cleaned[:500]


def validate_logo_url(url: str) -> str:
    cleaned = str(url or "").strip()
    if not cleaned:
        return ""
    if cleaned.startswith("//"):
        raise PaymentsServiceError(
            "Logo URL must use https://, http://, a relative path, or a raster image upload.",
            status_code=422,
            code="invalid_logo_url",
        )
    if cleaned.startswith("/"):
        return cleaned[:500]
    lowered = cleaned.lower()
    if lowered.startswith(("http://", "https://")):
        parsed = urlparse(cleaned)
        if not parsed.netloc:
            raise PaymentsServiceError(
                "Logo URL must be a valid web URL.",
                status_code=422,
                code="invalid_logo_url",
            )
        return cleaned[:500]
    if lowered.startswith("data:image/"):
        if len(cleaned) > MAX_DATA_IMAGE_LENGTH or not ALLOWED_DATA_IMAGE_RE.match(cleaned):
            raise PaymentsServiceError(
                "Logo image must be a PNG, JPEG, WebP, or GIF image under 400 KB.",
                status_code=422,
                code="invalid_logo_image",
            )
        return cleaned
    raise PaymentsServiceError(
        "Unsupported logo URL scheme.",
        status_code=422,
        code="invalid_logo_url",
    )


def _is_secret_key(key: str) -> bool:
    if key in SECRET_CONFIG_KEYS:
        return True
    lowered = key.lower()
    return any(word in lowered for word in SECRET_KEY_INDICATORS)


def split_and_validate_config(
    raw_config: dict | None,
    *,
    existing_public: dict | None = None,
    existing_secrets: dict | None = None,
) -> tuple[dict, dict]:
    """Separate public settings from write-only secrets and encrypt secrets at rest."""
    public_cfg = dict(existing_public or {})
    secret_cfg = dict(existing_secrets or {})

    if not isinstance(raw_config, dict):
        return public_cfg, secret_cfg

    for raw_key, raw_value in raw_config.items():
        key = str(raw_key).strip()
        if not key or key in ("hasSecret", "hasWebhookSecret"):
            continue

        if _is_secret_key(key):
            val_str = str(raw_value or "").strip()
            if val_str:
                secret_cfg[key] = encrypt_gateway_secret(val_str)
            continue

        if key not in PUBLIC_CONFIG_KEYS:
            continue

        if key == "requirePhoneVerification":
            public_cfg[key] = bool(raw_value)
        elif key == "webhookUrl":
            public_cfg[key] = validate_safe_http_url(
                str(raw_value or ""), field_label="Webhook URL"
            )
        elif key == "paymentAction":
            val = str(raw_value or "capture").strip().lower()
            public_cfg[key] = val if val in ("capture", "authorize") else "capture"
        else:
            public_cfg[key] = str(raw_value or "").strip()[:200]

    # Defense in depth: ensure no secret key ever lingers in public_cfg
    for bad_key in list(public_cfg.keys()):
        if _is_secret_key(bad_key):
            public_cfg.pop(bad_key, None)

    return public_cfg, secret_cfg


def calculate_fee(amount: int, fee_percent: Decimal | float | int = 0, fixed_fee: int = 0) -> int:
    safe_amount = max(0, int(amount or 0))
    pct = max(Decimal("0"), Decimal(str(fee_percent or 0)))
    fixed = max(0, int(fixed_fee or 0))
    return round(float(Decimal(safe_amount) * pct / Decimal("100")) + fixed)


def calculate_net_amount(amount: int, fee: int = 0, refunded_amount: int = 0) -> int:
    return max(0, int(amount or 0) - int(fee or 0) - int(refunded_amount or 0))


def serialize_payment_method(method: PaymentMethod) -> dict:
    """Serialize a PaymentMethod for Admin API — NEVER returns raw secrets."""
    pub = dict(method.public_config) if isinstance(method.public_config, dict) else {}
    sec = method.secret_config if isinstance(method.secret_config, dict) else {}

    safe_config = {
        k: v for k, v in pub.items() if k in PUBLIC_CONFIG_KEYS and not _is_secret_key(k)
    }
    safe_config["hasSecret"] = bool(
        sec.get("secret") or sec.get("secretKey") or sec.get("clientSecret")
    )
    safe_config["hasWebhookSecret"] = bool(sec.get("webhookSecret"))

    return {
        "id": str(method.id),
        "code": method.code,
        "name": method.name,
        "provider": method.provider,
        "docsUrl": method.docs_url,
        "logoUrl": method.logo_url,
        "type": method.method_type,
        "description": method.description,
        "enabled": method.enabled,
        "isDefault": method.is_default,
        "mode": method.mode,
        "feePercent": float(method.fee_percent),
        "fixedFee": method.fixed_fee,
        "minAmount": method.min_amount,
        "maxAmount": method.max_amount,
        "settlementDays": method.settlement_days,
        "currencies": method.currencies
        if isinstance(method.currencies, list) and method.currencies
        else ["INR"],
        "displayOrder": method.display_order,
        "instructions": method.instructions,
        "config": safe_config,
        "updatedAt": method.updated_at.isoformat() if method.updated_at else None,
        "createdAt": method.created_at.isoformat() if method.created_at else None,
    }


def serialize_public_payment_method(method: PaymentMethod) -> dict:
    """Serialize an enabled PaymentMethod for public storefront checkout (strictly non-secret)."""
    pub = method.public_config if isinstance(method.public_config, dict) else {}
    sec = method.secret_config if isinstance(method.secret_config, dict) else {}
    checkout_config = {
        k: v for k, v in pub.items() if k in STOREFRONT_SAFE_CONFIG_KEYS and not _is_secret_key(k)
    }

    if method.code == "razorpay":
        credentials_ready = bool(str(pub.get("key") or "").strip() and sec.get("secret"))
    elif method.code == "stripe":
        credentials_ready = bool(sec.get("secretKey"))
    elif method.code == "paypal":
        credentials_ready = bool(str(pub.get("clientId") or "").strip() and sec.get("clientSecret"))
    else:
        credentials_ready = True

    return {
        "id": str(method.id),
        "code": method.code,
        "name": method.name,
        "provider": method.provider,
        "logoUrl": method.logo_url,
        "type": method.method_type,
        "description": method.description,
        "isDefault": method.is_default,
        "mode": method.mode,
        "feePercent": float(method.fee_percent),
        "fixedFee": method.fixed_fee,
        "minAmount": method.min_amount,
        "maxAmount": method.max_amount,
        "currencies": method.currencies
        if isinstance(method.currencies, list) and method.currencies
        else ["INR"],
        "displayOrder": method.display_order,
        "instructions": method.instructions,
        "credentialsReady": credentials_ready,
        "config": checkout_config,
    }


def serialize_transaction(txn: PaymentTransaction) -> dict:
    return {
        "id": str(txn.id),
        "code": txn.code,
        "chargeId": txn.charge_id,
        "orderId": str(txn.order_id) if txn.order_id else "",
        "orderNumber": txn.order_number,
        "customer": {
            "name": txn.customer_name,
            "email": txn.customer_email,
            "phone": txn.customer_phone,
        },
        "paymentMethod": {
            "code": txn.payment_method_code,
            "label": txn.payment_method_label,
        },
        "currency": txn.currency,
        "amount": txn.amount,
        "fee": txn.fee,
        "refundedAmount": txn.refunded_amount,
        "netAmount": txn.net_amount,
        "status": txn.status,
        "gatewayMessage": txn.gateway_message,
        "refunds": txn.refunds if isinstance(txn.refunds, list) else [],
        "history": txn.history if isinstance(txn.history, list) else [],
        "createdAt": txn.created_at.isoformat() if txn.created_at else None,
        "updatedAt": txn.updated_at.isoformat() if txn.updated_at else None,
    }


def summarize_transactions(items: list[dict]) -> dict:
    summary = {
        "count": 0,
        "completedCount": 0,
        "pendingCount": 0,
        "failedCount": 0,
        "grossVolume": 0,
        "netVolume": 0,
        "pendingVolume": 0,
        "refundedVolume": 0,
    }
    for item in items:
        summary["count"] += 1
        st = item["status"]
        if st in (TransactionStatus.COMPLETED, TransactionStatus.PARTIALLY_REFUNDED):
            summary["grossVolume"] += item["amount"]
            summary["netVolume"] += item["netAmount"]
            summary["completedCount"] += 1
        elif st == TransactionStatus.PENDING:
            summary["pendingVolume"] += item["amount"]
            summary["pendingCount"] += 1
        elif st == TransactionStatus.FAILED:
            summary["failedCount"] += 1
        if item["refundedAmount"] > 0:
            summary["refundedVolume"] += item["refundedAmount"]
    return summary


def _log_payments_activity(
    *,
    admin,
    action_text: str,
    reference_code: str = "",
    amount_inr: int | None = None,
) -> None:
    if admin is None:
        actor_type = ActivityActorType.SYSTEM
    elif getattr(admin, "role", "") == AdminRole.OWNER:
        actor_type = ActivityActorType.OWNER
    else:
        actor_type = ActivityActorType.STAFF

    record_admin_activity(
        action_text=action_text[:255],
        actor_type=actor_type,
        actor_admin=admin,
        reference_code=reference_code[:40],
        amount_inr=amount_inr,
        category="payments",
    )


def _normalize_currencies(raw: list[str] | None) -> list[str]:
    if not raw:
        return ["INR"]
    cleaned = []
    for item in raw:
        code = str(item or "").strip().upper()[:8]
        if code and code not in cleaned:
            cleaned.append(code)
    return cleaned or ["INR"]


def _resolve_method(method_ref: str) -> PaymentMethod | None:
    raw = str(method_ref or "").strip()
    if not raw:
        return None
    try:
        parsed = uuid.UUID(raw)
        return PaymentMethod.objects.filter(id=parsed).first()
    except ValueError:
        return PaymentMethod.objects.filter(code=raw).first()


def _resolve_transaction(txn_ref: str, *, for_update: bool = False) -> PaymentTransaction | None:
    raw = str(txn_ref or "").strip()
    if not raw:
        return None
    qs = (
        PaymentTransaction.objects.select_for_update() if for_update else PaymentTransaction.objects
    )
    try:
        parsed = uuid.UUID(raw)
        return qs.filter(id=parsed).first()
    except ValueError:
        return qs.filter(code__iexact=raw).first()


def _next_txn_sequence() -> int:
    last = PaymentTransaction.objects.aggregate(max_seq=models.Max("txn_seq"))["max_seq"] or 1000
    return int(last) + 1


# ---------------------------------------------------------------------------
# Payment Methods CRUD
# ---------------------------------------------------------------------------


def list_payment_methods(
    *, search: str = "", method_type: str = "", status_filter: str = ""
) -> dict:
    all_methods = list(PaymentMethod.objects.all().order_by("display_order", "created_at"))
    q = search.strip().lower()

    filtered = []
    for method in all_methods:
        if method_type and method.method_type != method_type:
            continue
        if status_filter == "enabled" and not method.enabled:
            continue
        if status_filter == "disabled" and method.enabled:
            continue
        if q:
            hay = f"{method.name} {method.provider} {method.code} {method.description}".lower()
            if q not in hay:
                continue
        filtered.append(serialize_payment_method(method))

    active_count = sum(1 for item in all_methods if item.enabled)
    default_method = next((item for item in all_methods if item.is_default), None)

    return {
        "data": filtered,
        "meta": {
            "total": len(all_methods),
            "filteredTotal": len(filtered),
            "activeCount": active_count,
            "defaultMethodId": str(default_method.id) if default_method else None,
            "defaultMethodName": default_method.name if default_method else "None",
        },
    }


def list_public_payment_methods() -> list[dict]:
    qs = PaymentMethod.objects.filter(enabled=True).order_by("display_order", "created_at")
    return [serialize_public_payment_method(m) for m in qs]


def create_payment_method(*, admin, data: dict) -> dict:
    name = str(data.get("name") or "").strip()
    if not name:
        raise PaymentsServiceError(
            "Payment method name is required.", status_code=422, code="invalid_name"
        )

    code = normalize_method_code(data.get("code") or name)
    if PaymentMethod.objects.filter(code=code).exists():
        raise PaymentsServiceError(
            f'A payment method with code "{code}" already exists.',
            status_code=409,
            code="duplicate_code",
        )

    min_amount = max(0, int(data.get("minAmount") or 0))
    max_amount = max(0, int(data.get("maxAmount") or 0))
    if max_amount > 0 and min_amount > max_amount:
        raise PaymentsServiceError(
            "Minimum order amount cannot exceed maximum order amount.",
            status_code=422,
            code="invalid_limits",
        )

    docs_url = validate_safe_http_url(data.get("docsUrl", ""), field_label="Documentation URL")
    logo_url = validate_logo_url(data.get("logoUrl", ""))
    public_cfg, secret_cfg = split_and_validate_config(data.get("config"))

    is_default = bool(data.get("isDefault", False))
    enabled = True if is_default else bool(data.get("enabled", True))
    display_order = data.get("displayOrder")
    if display_order is None:
        max_order = PaymentMethod.objects.aggregate(m=models.Max("display_order"))["m"] or 0
        display_order = int(max_order) + 1

    with transaction.atomic():
        if is_default:
            PaymentMethod.objects.filter(is_default=True).update(is_default=False)

        method = PaymentMethod.objects.create(
            code=code,
            name=name[:120],
            provider=(str(data.get("provider") or name).strip())[:120],
            docs_url=docs_url,
            logo_url=logo_url,
            method_type=data.get("type", PaymentMethodType.ONLINE),
            description=str(data.get("description") or "").strip()[:1000],
            enabled=enabled,
            is_default=is_default,
            mode=data.get("mode", PaymentMethodMode.LIVE),
            fee_percent=Decimal(str(data.get("feePercent") or "0.00")),
            fixed_fee=max(0, int(data.get("fixedFee") or 0)),
            min_amount=min_amount,
            max_amount=max_amount,
            settlement_days=(str(data.get("settlementDays") or "1-2 business days").strip())[:80],
            currencies=_normalize_currencies(data.get("currencies")),
            display_order=int(display_order),
            instructions=str(data.get("instructions") or "").strip()[:2000],
            public_config=public_cfg,
            secret_config=secret_cfg,
        )

    invalidate_payments_cache()
    invalidate_ecommerce_cache(include_dashboard=False)
    _log_payments_activity(
        admin=admin,
        action_text=f"added payment method {method.name}",
        reference_code=method.code,
    )
    return serialize_payment_method(method)


def update_payment_method(*, admin, method_ref: str, data: dict) -> dict:
    with transaction.atomic():
        method = _resolve_method(method_ref)
        if method is None:
            raise PaymentsServiceError(
                "Payment method not found.", status_code=404, code="not_found"
            )
        method = PaymentMethod.objects.select_for_update().get(id=method.id)

        if "name" in data:
            name = str(data["name"] or "").strip()
            if not name:
                raise PaymentsServiceError(
                    "Payment method name is required.", status_code=422, code="invalid_name"
                )
            method.name = name[:120]
        if "provider" in data:
            method.provider = str(data["provider"] or "").strip()[:120]
        if "docsUrl" in data:
            method.docs_url = validate_safe_http_url(
                data["docsUrl"], field_label="Documentation URL"
            )
        if "logoUrl" in data:
            method.logo_url = validate_logo_url(data["logoUrl"])
        if "type" in data:
            method.method_type = data["type"]
        if "description" in data:
            method.description = str(data["description"] or "").strip()[:1000]
        if "mode" in data:
            method.mode = data["mode"]
        if "feePercent" in data:
            method.fee_percent = Decimal(str(data["feePercent"]))
        if "fixedFee" in data:
            method.fixed_fee = max(0, int(data["fixedFee"]))

        next_min = max(0, int(data["minAmount"])) if "minAmount" in data else method.min_amount
        next_max = max(0, int(data["maxAmount"])) if "maxAmount" in data else method.max_amount
        if next_max > 0 and next_min > next_max:
            raise PaymentsServiceError(
                "Minimum order amount cannot exceed maximum order amount.",
                status_code=422,
                code="invalid_limits",
            )
        method.min_amount = next_min
        method.max_amount = next_max

        if "settlementDays" in data:
            method.settlement_days = (
                str(data["settlementDays"] or "").strip() or "1-2 business days"
            )[:80]
        if "currencies" in data:
            method.currencies = _normalize_currencies(data["currencies"])
        if "displayOrder" in data:
            method.display_order = max(1, int(data["displayOrder"]))
        if "instructions" in data:
            method.instructions = str(data["instructions"] or "").strip()[:2000]

        if "config" in data:
            pub_cfg, sec_cfg = split_and_validate_config(
                data["config"],
                existing_public=method.public_config,
                existing_secrets=method.secret_config,
            )
            method.public_config = pub_cfg
            method.secret_config = sec_cfg

        if "enabled" in data:
            next_enabled = bool(data["enabled"])
            if not next_enabled and method.is_default and not data.get("isDefault", False):
                raise PaymentsServiceError(
                    "Set another default payment method before disabling this one.",
                    status_code=422,
                    code="cannot_disable_default",
                )
            method.enabled = next_enabled

        if data.get("isDefault"):
            PaymentMethod.objects.filter(is_default=True).exclude(id=method.id).update(
                is_default=False
            )
            method.is_default = True
            method.enabled = True

        method.save()

    invalidate_payments_cache()
    invalidate_ecommerce_cache(include_dashboard=False)
    _log_payments_activity(
        admin=admin,
        action_text=f"updated payment method {method.name}",
        reference_code=method.code,
    )
    return serialize_payment_method(method)


def toggle_payment_method(*, admin, method_ref: str) -> dict:
    with transaction.atomic():
        method = _resolve_method(method_ref)
        if method is None:
            raise PaymentsServiceError(
                "Payment method not found.", status_code=404, code="not_found"
            )
        method = PaymentMethod.objects.select_for_update().get(id=method.id)
        if method.enabled and method.is_default:
            raise PaymentsServiceError(
                "Set another default payment method before disabling this one.",
                status_code=422,
                code="cannot_disable_default",
            )
        method.enabled = not method.enabled
        method.save(update_fields=["enabled", "updated_at"])

    invalidate_payments_cache()
    invalidate_ecommerce_cache(include_dashboard=False)
    verb = "activated" if method.enabled else "deactivated"
    _log_payments_activity(
        admin=admin,
        action_text=f"{verb} payment method {method.name}",
        reference_code=method.code,
    )
    return serialize_payment_method(method)


def set_default_payment_method(*, admin, method_ref: str) -> dict:
    with transaction.atomic():
        method = _resolve_method(method_ref)
        if method is None:
            raise PaymentsServiceError(
                "Payment method not found.", status_code=404, code="not_found"
            )
        method = PaymentMethod.objects.select_for_update().get(id=method.id)
        PaymentMethod.objects.filter(is_default=True).exclude(id=method.id).update(is_default=False)
        method.is_default = True
        method.enabled = True
        method.save(update_fields=["is_default", "enabled", "updated_at"])

    invalidate_payments_cache()
    invalidate_ecommerce_cache(include_dashboard=False)
    _log_payments_activity(
        admin=admin,
        action_text=f"set {method.name} as default payment method",
        reference_code=method.code,
    )
    return serialize_payment_method(method)


def delete_payment_method(*, admin, method_ref: str) -> dict:
    with transaction.atomic():
        method = _resolve_method(method_ref)
        if method is None:
            return {"deleted": False}
        method = PaymentMethod.objects.select_for_update().get(id=method.id)
        if method.is_default:
            raise PaymentsServiceError(
                "Cannot delete the default payment method. Choose another default first.",
                status_code=422,
                code="cannot_delete_default",
            )
        name = method.name
        code = method.code
        method.delete()

    invalidate_payments_cache()
    invalidate_ecommerce_cache(include_dashboard=False)
    _log_payments_activity(
        admin=admin,
        action_text=f"deleted payment method {name}",
        reference_code=code,
    )
    return {"deleted": True}


# ---------------------------------------------------------------------------
# Payment Transactions & Refunds
# ---------------------------------------------------------------------------


def _sync_linked_order_payment_status(txn: PaymentTransaction) -> None:
    """Keep linked Ecommerce Order.payment_status aligned when transaction changes."""
    if not txn.order_id:
        return
    from apps.ecommerce.sections.orders import Order

    updated = Order.objects.filter(id=txn.order_id).update(
        payment_status=txn.status,
        updated_at=timezone.now(),
    )
    if updated:
        invalidate_ecommerce_cache()


def create_transaction(*, admin, data: dict) -> dict:
    customer = data.get("customer") if isinstance(data.get("customer"), dict) else {}
    pm = data.get("paymentMethod") if isinstance(data.get("paymentMethod"), dict) else {}
    pm_code = normalize_method_code(pm.get("code") or "cod")
    pm_obj = PaymentMethod.objects.filter(code=pm_code).first()
    pm_label = str(pm.get("label") or (pm_obj.name if pm_obj else pm_code)).strip()[:120]

    amount = max(0, int(data.get("amount") or 0))
    if "fee" in data and data["fee"] is not None:
        fee = max(0, int(data["fee"]))
    elif pm_obj is not None:
        fee = calculate_fee(amount, pm_obj.fee_percent, pm_obj.fixed_fee)
    else:
        fee = 0

    txn_status = data.get("status", TransactionStatus.PENDING)
    if txn_status == TransactionStatus.FAILED:
        fee = 0
        net_amount = 0
    else:
        net_amount = calculate_net_amount(amount, fee, 0)

    order_id = data.get("orderId")
    order_number = str(data.get("orderNumber") or "").strip()[:40]
    if order_id and not order_number:
        from apps.ecommerce.sections.orders import Order

        order = Order.objects.filter(id=order_id).first()
        if order is not None:
            order_number = order.number

    now_iso = timezone.now().isoformat()
    actor = admin.name if admin else "System"

    with transaction.atomic():
        seq = _next_txn_sequence()
        charge_id = str(data.get("chargeId") or "").strip()[:80] or f"chg_{uuid.uuid4().hex[:14]}"
        txn = PaymentTransaction.objects.create(
            txn_seq=seq,
            code=f"TXN-{seq}",
            charge_id=charge_id,
            order_id=order_id,
            order_number=order_number,
            customer_name=str(customer.get("name") or "").strip()[:120],
            customer_email=str(customer.get("email") or "").strip().lower()[:140],
            customer_phone=str(customer.get("phone") or "").strip()[:32],
            payment_method_code=pm_code,
            payment_method_label=pm_label,
            currency=str(data.get("currency") or "INR").strip().upper()[:8],
            amount=amount,
            fee=fee,
            refunded_amount=0,
            net_amount=net_amount,
            status=txn_status,
            gateway_message=str(data.get("gatewayMessage") or f"Recorded via {pm_label}").strip()[
                :255
            ],
            refunds=[],
            history=[
                {
                    "status": txn_status,
                    "note": "Payment transaction recorded",
                    "by": actor,
                    "at": now_iso,
                }
            ],
        )

    invalidate_payments_cache()
    _log_payments_activity(
        admin=admin,
        action_text=f"recorded transaction {txn.code}",
        reference_code=txn.code,
        amount_inr=txn.amount,
    )
    return serialize_transaction(txn)


def list_transactions(
    *,
    search: str = "",
    status_filter: str = "",
    method_filter: str = "",
    date_from: str = "",
    date_to: str = "",
    amount_min: str = "",
    amount_max: str = "",
    sort_field: str = "createdAt",
    sort_order: str = "desc",
    page: int = 1,
    page_size: int = 10,
) -> dict:
    qs = PaymentTransaction.objects.all()
    if status_filter:
        qs = qs.filter(status=status_filter)
    if method_filter:
        qs = qs.filter(payment_method_code=method_filter)

    min_val = int(amount_min) if str(amount_min).isdigit() else None
    max_val = int(amount_max) if str(amount_max).isdigit() else None
    q = search.strip().lower()

    matched: list[dict] = []
    for txn in qs:
        created_day = txn.created_at.strftime("%Y-%m-%d") if txn.created_at else ""
        if q:
            hay = (
                f"{txn.id} {txn.code} {txn.charge_id} {txn.order_number} "
                f"{txn.customer_name} {txn.customer_email} {txn.payment_method_label}"
            ).lower()
            if q not in hay:
                continue
        if date_from and created_day < date_from:
            continue
        if date_to and created_day > date_to:
            continue
        if min_val is not None and txn.amount < min_val:
            continue
        if max_val is not None and txn.amount > max_val:
            continue
        matched.append(serialize_transaction(txn))

    summary = summarize_transactions(matched)

    reverse = sort_order.lower() != "asc"
    if sort_field == "amount":
        matched.sort(key=lambda item: item["amount"], reverse=reverse)
    elif sort_field == "fee":
        matched.sort(key=lambda item: item["fee"], reverse=reverse)
    elif sort_field == "netAmount":
        matched.sort(key=lambda item: item["netAmount"], reverse=reverse)
    elif sort_field == "customer":
        matched.sort(key=lambda item: item["customer"]["name"].lower(), reverse=reverse)
    elif sort_field == "method":
        matched.sort(key=lambda item: item["paymentMethod"]["label"].lower(), reverse=reverse)
    elif sort_field == "status":
        matched.sort(key=lambda item: item["status"], reverse=reverse)
    elif sort_field in ("id", "code"):
        matched.sort(key=lambda item: item["code"], reverse=reverse)
    else:
        matched.sort(key=lambda item: item["createdAt"] or "", reverse=reverse)

    safe_size = max(1, min(100, int(page_size or 10)))
    total = len(matched)
    total_pages = max(1, (total + safe_size - 1) // safe_size)
    safe_page = min(max(1, int(page or 1)), total_pages)
    start = (safe_page - 1) * safe_size

    return {
        "data": matched[start : start + safe_size],
        "meta": {
            "page": safe_page,
            "pageSize": safe_size,
            "total": total,
            "totalPages": total_pages,
        },
        "summary": summary,
    }


def get_transaction(txn_ref: str) -> dict | None:
    txn = _resolve_transaction(txn_ref)
    return serialize_transaction(txn) if txn is not None else None


def update_transaction_status(*, admin, txn_ref: str, target_status: str, note: str = "") -> dict:
    actor = admin.name if admin else "System"
    now_iso = timezone.now().isoformat()

    with transaction.atomic():
        txn = _resolve_transaction(txn_ref, for_update=True)
        if txn is None:
            raise PaymentsServiceError("Transaction not found.", status_code=404, code="not_found")

        txn.status = target_status
        if target_status == TransactionStatus.FAILED:
            txn.fee = 0
            txn.net_amount = 0
        else:
            txn.net_amount = calculate_net_amount(txn.amount, txn.fee, txn.refunded_amount)

        history = list(txn.history or [])
        history.append(
            {
                "status": target_status,
                "note": (note or "").strip()
                or f"Status updated to {target_status.replace('_', ' ')}",
                "by": actor,
                "at": now_iso,
            }
        )
        txn.history = history
        txn.save(update_fields=["status", "fee", "net_amount", "history", "updated_at"])
        _sync_linked_order_payment_status(txn)

    invalidate_payments_cache()
    _log_payments_activity(
        admin=admin,
        action_text=f"updated transaction {txn.code} status to {target_status}",
        reference_code=txn.code,
    )
    return serialize_transaction(txn)


def refund_transaction(*, admin, txn_ref: str, amount: int, reason: str = "") -> dict:
    actor = admin.name if admin else "System"
    now_iso = timezone.now().isoformat()

    with transaction.atomic():
        txn = _resolve_transaction(txn_ref, for_update=True)
        if txn is None:
            raise PaymentsServiceError("Transaction not found.", status_code=404, code="not_found")

        if txn.status in (
            TransactionStatus.FAILED,
            TransactionStatus.PENDING,
            TransactionStatus.REFUNDED,
        ):
            raise PaymentsServiceError(
                "This transaction is not eligible for a refund.",
                status_code=422,
                code="not_refundable",
            )

        remaining = max(0, txn.amount - txn.refunded_amount)
        if amount <= 0:
            raise PaymentsServiceError(
                "Enter a valid refund amount greater than zero.",
                status_code=422,
                code="invalid_refund",
            )
        if amount > remaining:
            raise PaymentsServiceError(
                f"Refund amount cannot exceed the remaining refundable balance ({remaining}).",
                status_code=422,
                code="refund_exceeds_balance",
            )

        txn.refunded_amount += amount
        txn.status = (
            TransactionStatus.REFUNDED
            if txn.refunded_amount >= txn.amount
            else TransactionStatus.PARTIALLY_REFUNDED
        )
        txn.net_amount = calculate_net_amount(txn.amount, txn.fee, txn.refunded_amount)

        clean_reason = (reason or "").strip()
        refunds = list(txn.refunds or [])
        refunds.insert(
            0,
            {
                "id": f"REF-{uuid.uuid4().hex[:6].upper()}",
                "amount": amount,
                "reason": clean_reason or "Refund issued from admin panel",
                "by": actor,
                "at": now_iso,
            },
        )
        txn.refunds = refunds

        history = list(txn.history or [])
        history.append(
            {
                "status": txn.status,
                "note": f"Refunded {amount}: {clean_reason}"
                if clean_reason
                else f"Refunded {amount}",
                "by": actor,
                "at": now_iso,
            }
        )
        txn.history = history
        txn.save(
            update_fields=[
                "refunded_amount",
                "status",
                "net_amount",
                "refunds",
                "history",
                "updated_at",
            ]
        )
        _sync_linked_order_payment_status(txn)

    invalidate_payments_cache()
    _log_payments_activity(
        admin=admin,
        action_text=f"issued refund on transaction {txn.code}",
        reference_code=txn.code,
        amount_inr=amount,
    )
    return serialize_transaction(txn)


def delete_transaction(*, admin, txn_ref: str) -> dict:
    with transaction.atomic():
        txn = _resolve_transaction(txn_ref, for_update=True)
        if txn is None:
            return {"deleted": False}
        code = txn.code
        txn.delete()

    invalidate_payments_cache()
    _log_payments_activity(
        admin=admin,
        action_text=f"deleted transaction {code}",
        reference_code=code,
    )
    return {"deleted": True}


def bulk_update_transaction_status(*, admin, refs: list[str], target_status: str) -> dict:
    actor = admin.name if admin else "System"
    now_iso = timezone.now().isoformat()
    updated: list[str] = []

    with transaction.atomic():
        for raw_ref in dict.fromkeys(refs):
            txn = _resolve_transaction(raw_ref, for_update=True)
            if txn is None:
                continue
            txn.status = target_status
            if target_status == TransactionStatus.FAILED:
                txn.fee = 0
                txn.net_amount = 0
            else:
                txn.net_amount = calculate_net_amount(txn.amount, txn.fee, txn.refunded_amount)
            history = list(txn.history or [])
            history.append(
                {
                    "status": target_status,
                    "note": f"Bulk status update to {target_status.replace('_', ' ')}",
                    "by": actor,
                    "at": now_iso,
                }
            )
            txn.history = history
            txn.save(update_fields=["status", "fee", "net_amount", "history", "updated_at"])
            _sync_linked_order_payment_status(txn)
            updated.append(str(txn.id))

    if updated:
        invalidate_payments_cache()
        _log_payments_activity(
            admin=admin,
            action_text=f"bulk updated {len(updated)} transaction(s) to {target_status}",
        )
    return {"updated": updated}


def bulk_delete_transactions(*, admin, refs: list[str]) -> dict:
    deleted: list[str] = []

    with transaction.atomic():
        for raw_ref in dict.fromkeys(refs):
            txn = _resolve_transaction(raw_ref, for_update=True)
            if txn is None:
                continue
            deleted.append(str(txn.id))
            txn.delete()

    if deleted:
        invalidate_payments_cache()
        _log_payments_activity(
            admin=admin,
            action_text=f"deleted {len(deleted)} transaction(s)",
        )
    return {"deleted": deleted}


# ---------------------------------------------------------------------------
# Ecommerce Order <-> PaymentTransaction Automatic Sync
# ---------------------------------------------------------------------------


def sync_transaction_for_order(order) -> PaymentTransaction:
    """Create or update the PaymentTransaction linked to an Ecommerce Order."""
    existing = PaymentTransaction.objects.filter(order=order).first()
    pm_code = normalize_method_code(order.payment_method_code or "cod")
    pm_obj = PaymentMethod.objects.filter(code=pm_code).first()

    if existing is None:
        fee = (
            0
            if order.payment_status == TransactionStatus.FAILED
            else (
                calculate_fee(order.total, pm_obj.fee_percent, pm_obj.fixed_fee)
                if pm_obj is not None
                else 0
            )
        )
        net_amount = (
            0
            if order.payment_status == TransactionStatus.FAILED
            else calculate_net_amount(order.total, fee, 0)
        )
        seq = _next_txn_sequence()
        now_iso = timezone.now().isoformat()
        txn = PaymentTransaction.objects.create(
            txn_seq=seq,
            code=f"TXN-{seq}",
            charge_id=f"chg_{uuid.uuid4().hex[:14]}",
            order=order,
            order_number=order.number,
            customer_name=order.customer_name[:120],
            customer_email=order.customer_email[:140],
            customer_phone=order.customer_phone[:32],
            payment_method_code=pm_code,
            payment_method_label=order.payment_method_label[:120],
            currency=order.currency[:8],
            amount=order.total,
            fee=fee,
            refunded_amount=0,
            net_amount=net_amount,
            status=order.payment_status,
            gateway_message=f"Linked to order {order.number}",
            refunds=[],
            history=[
                {
                    "status": order.payment_status,
                    "note": f"Transaction created from order {order.number}",
                    "by": "System",
                    "at": now_iso,
                }
            ],
        )
        invalidate_payments_cache()
        return txn

    existing.order_number = order.number
    existing.customer_name = order.customer_name[:120]
    existing.customer_email = order.customer_email[:140]
    existing.customer_phone = order.customer_phone[:32]
    existing.payment_method_code = pm_code
    existing.payment_method_label = order.payment_method_label[:120]
    existing.currency = order.currency[:8]
    existing.amount = order.total
    existing.status = order.payment_status
    if existing.status == TransactionStatus.FAILED:
        existing.fee = 0
        existing.net_amount = 0
    else:
        existing.net_amount = calculate_net_amount(
            existing.amount, existing.fee, existing.refunded_amount
        )
    existing.save(
        update_fields=[
            "order_number",
            "customer_name",
            "customer_email",
            "customer_phone",
            "payment_method_code",
            "payment_method_label",
            "currency",
            "amount",
            "status",
            "fee",
            "net_amount",
            "updated_at",
        ]
    )
    invalidate_payments_cache()
    return existing


def sync_order_refund_to_transaction(order, *, amount: int, reason: str, actor: str) -> None:
    """Record an order-initiated refund on its linked PaymentTransaction."""
    txn = PaymentTransaction.objects.select_for_update().filter(order=order).first()
    if txn is None:
        txn = sync_transaction_for_order(order)

    remaining = max(0, txn.amount - txn.refunded_amount)
    applied = min(max(0, int(amount)), remaining)
    if applied <= 0:
        return

    now_iso = timezone.now().isoformat()
    txn.refunded_amount += applied
    txn.status = (
        TransactionStatus.REFUNDED
        if txn.refunded_amount >= txn.amount
        else TransactionStatus.PARTIALLY_REFUNDED
    )
    txn.net_amount = calculate_net_amount(txn.amount, txn.fee, txn.refunded_amount)

    refunds = list(txn.refunds or [])
    refunds.insert(
        0,
        {
            "id": f"REF-{uuid.uuid4().hex[:6].upper()}",
            "amount": applied,
            "reason": (reason or "").strip() or f"Refund issued on order {order.number}",
            "by": actor or "System",
            "at": now_iso,
        },
    )
    txn.refunds = refunds

    history = list(txn.history or [])
    history.append(
        {
            "status": txn.status,
            "note": f"Order refund synced ({applied})",
            "by": actor or "System",
            "at": now_iso,
        }
    )
    txn.history = history
    txn.save(
        update_fields=[
            "refunded_amount",
            "status",
            "net_amount",
            "refunds",
            "history",
            "updated_at",
        ]
    )
    invalidate_payments_cache()
