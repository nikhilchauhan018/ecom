"""Live storefront checkout & gateway verification (COD, UPI, Bank, Razorpay, Stripe, PayPal)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import re
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import F
from django.utils import timezone

from apps.ecommerce.cache import invalidate_ecommerce_cache
from apps.ecommerce.sections.discounts import DiscountCoupon, evaluate_coupon
from apps.ecommerce.sections.orders import (
    Order,
    OrderStatus,
    PaymentStatus,
    _sync_order_downstream,
    create_order,
)
from apps.ecommerce.sections.products import Product, ProductVariant
from apps.locations.models import LocationCountry
from apps.locations.services import (
    evaluate_location_serviceability,
    get_or_create_location_settings,
)
from apps.payments.cache import invalidate_payments_cache
from apps.payments.models import (
    PaymentMethod,
    PaymentMethodMode,
    PaymentTransaction,
    TransactionStatus,
)
from apps.payments.services import (
    PaymentsServiceError,
    decrypt_gateway_secret,
    normalize_method_code,
    serialize_public_payment_method,
)

logger = logging.getLogger(__name__)

STRIPE_SESSION_ID_RE = re.compile(r"^cs_(?:test|live)_[A-Za-z0-9_]{8,120}$")
PAYPAL_ORDER_ID_RE = re.compile(r"^[A-Z0-9]{10,40}$")
RAZORPAY_ID_RE = re.compile(r"^[A-Za-z0-9_]{6,80}$")
HTTP_TIMEOUT_SECONDS = 15


ALLOWED_GATEWAY_HOSTS = {
    "api.razorpay.com",
    "api.stripe.com",
    "api-m.paypal.com",
    "api-m.sandbox.paypal.com",
}


def _gateway_http_json(
    *,
    url: str,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    json_body: dict | None = None,
    form_body: dict[str, str] | None = None,
) -> dict:
    """Perform a bounded HTTPS request to an allowlisted payment gateway endpoint."""
    parsed_url = urllib.parse.urlparse(url)
    if (
        parsed_url.scheme != "https"
        or (parsed_url.hostname or "").lower() not in ALLOWED_GATEWAY_HOSTS
    ):
        raise PaymentsServiceError(
            "Blocked unsupported payment gateway host.",
            status_code=502,
            code="gateway_invalid_host",
        )

    req_headers = {"Accept": "application/json", **(headers or {})}
    payload_bytes: bytes | None = None

    if json_body is not None:
        payload_bytes = json.dumps(json_body).encode()
        req_headers["Content-Type"] = "application/json"
    elif form_body is not None:
        payload_bytes = urllib.parse.urlencode(form_body).encode()
        req_headers["Content-Type"] = "application/x-www-form-urlencoded"

    request = urllib.request.Request(  # noqa: S310
        url=url,
        data=payload_bytes,
        headers=req_headers,
        method=method.upper(),
    )
    try:
        with urllib.request.urlopen(request, timeout=HTTP_TIMEOUT_SECONDS) as response:  # noqa: S310
            raw = response.read().decode("utf-8", errors="replace")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="replace")
            parsed = json.loads(body)
        except Exception:
            parsed = {}
        gateway_msg = (
            (parsed.get("error") or {}).get("description")
            or (parsed.get("error") or {}).get("message")
            or parsed.get("message")
            or parsed.get("error_description")
            or "Payment gateway rejected the request."
        )
        logger.warning("Payment gateway HTTP %s on %s: %s", exc.code, url, gateway_msg)
        raise PaymentsServiceError(
            str(gateway_msg)[:240],
            status_code=502,
            code="gateway_rejected",
        ) from exc
    except Exception as exc:
        logger.warning("Payment gateway network failure on %s: %s", url, type(exc).__name__)
        raise PaymentsServiceError(
            "Unable to reach payment gateway right now. Please try again.",
            status_code=502,
            code="gateway_unreachable",
        ) from exc


def _validate_return_origin(raw_origin: str) -> str:
    """Validate frontend origin for Stripe/PayPal redirect return URLs to prevent open redirects."""
    cleaned = str(raw_origin or "").strip().rstrip("/")
    if not cleaned:
        return "http://localhost:3000"
    parsed = urllib.parse.urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return "http://localhost:3000"

    allowed_origins = set(getattr(settings, "CORS_ALLOWED_ORIGINS", []) or [])
    host = (parsed.hostname or "").lower()
    if cleaned in allowed_origins:
        return cleaned
    if host in ("localhost", "127.0.0.1"):
        return f"{parsed.scheme}://{parsed.netloc}"
    if parsed.scheme == "https" and (
        host.endswith(".run.app") or host.endswith(".vercel.app") or host.endswith(".netlify.app")
    ):
        return f"{parsed.scheme}://{parsed.netloc}"
    return "http://localhost:3000"


def _resolve_order(order_ref: str, *, for_update: bool = False) -> Order | None:
    raw = str(order_ref or "").strip()
    if not raw:
        return None
    qs = Order.objects.select_for_update() if for_update else Order.objects
    qs = qs.prefetch_related("items")
    try:
        parsed = uuid.UUID(raw)
        return qs.filter(id=parsed).first()
    except ValueError:
        return qs.filter(number__iexact=raw).first()


def _serialize_storefront_order(
    order: Order,
    *,
    method: PaymentMethod | None = None,
    txn: PaymentTransaction | None = None,
    delivery_estimate: str = "",
) -> dict:
    eta = (order.created_at or timezone.now()) + timedelta(days=4)
    delivery = order.delivery if isinstance(order.delivery, dict) else {}
    est = delivery_estimate or delivery.get("estimate") or "3-5 business days"
    return {
        "id": order.number,
        "orderUuid": str(order.id),
        "number": order.number,
        "placedAt": order.created_at.isoformat()
        if order.created_at
        else timezone.now().isoformat(),
        "status": order.status,
        "paymentStatus": order.payment_status,
        "paymentMethod": order.payment_method_label,
        "paymentMethodCode": order.payment_method_code,
        "transactionCode": txn.code if txn else "",
        "chargeId": txn.charge_id if txn else "",
        "currency": order.currency,
        "subtotal": order.subtotal,
        "shipping": order.shipping,
        "discount": order.discount,
        "tax": order.tax,
        "total": order.total,
        "shippingAddress": order.shipping_address
        if isinstance(order.shipping_address, dict)
        else {},
        "deliveryEstimate": est,
        "eta": eta.isoformat(),
        "paymentInstructions": method.instructions if method else "",
        "paymentDetails": serialize_public_payment_method(method)["config"] if method else {},
        "isGuest": True,
        "items": [
            {
                "id": str(item.id),
                "productId": item.product_id_ref,
                "name": item.name,
                "variant": item.variant,
                "sku": item.sku,
                "qty": item.qty,
                "price": item.unit_price,
                "total": item.total,
                "image": item.image,
                "color": "#d5dce2",
            }
            for item in order.items.all()
        ],
        "timeline": order.history if isinstance(order.history, list) else [],
    }


def _resolve_authoritative_unit_price(item: dict) -> tuple[int, str, str]:
    """Use authoritative DB product/variant price when available, else bounded positive integer."""
    sku = str(item.get("sku") or "").strip()
    if sku:
        variant = ProductVariant.objects.select_related("product").filter(sku=sku).first()
        if variant is not None:
            price = variant.sale_price if variant.sale_price is not None else variant.price
            return max(0, int(price)), variant.product.name, variant.sku

    product_ref = str(item.get("productId") or "").strip()
    if product_ref:
        product = None
        try:
            product = (
                Product.objects.prefetch_related("variants")
                .filter(id=uuid.UUID(product_ref))
                .first()
            )
        except ValueError:
            product = Product.objects.prefetch_related("variants").filter(slug=product_ref).first()
        if product is not None:
            first_var = product.variants.first()
            if first_var is not None:
                price = (
                    first_var.sale_price if first_var.sale_price is not None else first_var.price
                )
                return max(0, int(price)), product.name, first_var.sku

    raw_price = item.get("unitPrice") if item.get("unitPrice") is not None else item.get("price")
    try:
        parsed_price = round(float(raw_price or 0))
    except (TypeError, ValueError) as exc:
        raise PaymentsServiceError(
            "Invalid product price in cart.", status_code=422, code="invalid_item"
        ) from exc
    if parsed_price <= 0 or parsed_price > 10_000_000:
        raise PaymentsServiceError(
            "Cart item prices must be greater than zero.", status_code=422, code="invalid_item"
        )
    return int(parsed_price), str(item.get("name") or "Product").strip()[:140], sku[:80]


def _create_razorpay_order(*, method: PaymentMethod, order: Order) -> dict:
    pub = method.public_config if isinstance(method.public_config, dict) else {}
    sec = method.secret_config if isinstance(method.secret_config, dict) else {}
    key_id = str(pub.get("key") or "").strip()
    key_secret = decrypt_gateway_secret(str(sec.get("secret") or ""))
    if not key_id or not key_secret:
        raise PaymentsServiceError(
            "Razorpay Key ID and Key Secret must be configured in Admin Payment Methods.",
            status_code=422,
            code="gateway_not_configured",
        )

    auth_token = base64.b64encode(f"{key_id}:{key_secret}".encode()).decode("ascii")
    payment_capture = 0 if str(pub.get("paymentAction") or "capture") == "authorize" else 1
    amount_minor = max(100, int(order.total) * 100)

    payload = _gateway_http_json(
        url="https://api.razorpay.com/v1/orders",
        method="POST",
        headers={"Authorization": f"Basic {auth_token}"},
        json_body={
            "amount": amount_minor,
            "currency": order.currency or "INR",
            "receipt": order.number[:40],
            "payment_capture": payment_capture,
            "notes": {"order_number": order.number, "order_id": str(order.id)},
        },
    )
    rzp_order_id = str(payload.get("id") or "").strip()
    if not rzp_order_id:
        raise PaymentsServiceError(
            "Razorpay did not return a valid order ID.",
            status_code=502,
            code="gateway_invalid_response",
        )
    return {
        "provider": "razorpay",
        "keyId": key_id,
        "razorpayOrderId": rzp_order_id,
        "amount": amount_minor,
        "currency": order.currency or "INR",
        "name": method.name or "Store Checkout",
        "description": f"Order {order.number}",
        "prefill": {
            "name": order.customer_name,
            "email": order.customer_email,
            "contact": order.customer_phone,
        },
    }


def _create_stripe_checkout_session(
    *, method: PaymentMethod, order: Order, return_origin: str
) -> dict:
    sec = method.secret_config if isinstance(method.secret_config, dict) else {}
    secret_key = decrypt_gateway_secret(str(sec.get("secretKey") or ""))
    if not secret_key:
        raise PaymentsServiceError(
            "Stripe Secret Key must be configured in Admin Payment Methods.",
            status_code=422,
            code="gateway_not_configured",
        )

    safe_origin = _validate_return_origin(return_origin)
    encoded_order = urllib.parse.quote(order.number, safe="")
    success_url = (
        f"{safe_origin}/checkout/success/{encoded_order}?stripe_session_id={{CHECKOUT_SESSION_ID}}"
    )
    cancel_url = f"{safe_origin}/checkout?payment_cancelled=1&order={encoded_order}"
    amount_minor = max(50, int(order.total) * 100)

    form_data = {
        "mode": "payment",
        "success_url": success_url,
        "cancel_url": cancel_url,
        "client_reference_id": order.number,
        "customer_email": order.customer_email,
        "line_items[0][price_data][currency]": (order.currency or "INR").lower(),
        "line_items[0][price_data][unit_amount]": str(amount_minor),
        "line_items[0][price_data][product_data][name]": f"Order {order.number}",
        "line_items[0][quantity]": "1",
        "metadata[order_number]": order.number,
        "metadata[order_id]": str(order.id),
    }

    payload = _gateway_http_json(
        url="https://api.stripe.com/v1/checkout/sessions",
        method="POST",
        headers={"Authorization": f"Bearer {secret_key}"},
        form_body=form_data,
    )
    session_id = str(payload.get("id") or "").strip()
    checkout_url = str(payload.get("url") or "").strip()
    if not session_id or not checkout_url.startswith("https://"):
        raise PaymentsServiceError(
            "Stripe did not return a valid checkout URL.",
            status_code=502,
            code="gateway_invalid_response",
        )
    return {
        "provider": "stripe",
        "sessionId": session_id,
        "checkoutUrl": checkout_url,
    }


def _paypal_api_base(method: PaymentMethod) -> str:
    return (
        "https://api-m.sandbox.paypal.com"
        if method.mode == PaymentMethodMode.SANDBOX
        else "https://api-m.paypal.com"
    )


def _get_paypal_access_token(method: PaymentMethod) -> str:
    pub = method.public_config if isinstance(method.public_config, dict) else {}
    sec = method.secret_config if isinstance(method.secret_config, dict) else {}
    client_id = str(pub.get("clientId") or "").strip()
    client_secret = decrypt_gateway_secret(str(sec.get("clientSecret") or ""))
    if not client_id or not client_secret:
        raise PaymentsServiceError(
            "PayPal Client ID and Client Secret must be configured in Admin Payment Methods.",
            status_code=422,
            code="gateway_not_configured",
        )

    auth_token = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode("ascii")
    token_resp = _gateway_http_json(
        url=f"{_paypal_api_base(method)}/v1/oauth2/token",
        method="POST",
        headers={"Authorization": f"Basic {auth_token}"},
        form_body={"grant_type": "client_credentials"},
    )
    access_token = str(token_resp.get("access_token") or "").strip()
    if not access_token:
        raise PaymentsServiceError(
            "Unable to authenticate with PayPal.",
            status_code=502,
            code="gateway_auth_failed",
        )
    return access_token


def _create_paypal_order(*, method: PaymentMethod, order: Order, return_origin: str) -> dict:
    access_token = _get_paypal_access_token(method)
    safe_origin = _validate_return_origin(return_origin)
    encoded_order = urllib.parse.quote(order.number, safe="")
    return_url = f"{safe_origin}/checkout/success/{encoded_order}?provider=paypal"
    cancel_url = f"{safe_origin}/checkout?payment_cancelled=1&order={encoded_order}"

    payload = _gateway_http_json(
        url=f"{_paypal_api_base(method)}/v2/checkout/orders",
        method="POST",
        headers={"Authorization": f"Bearer {access_token}"},
        json_body={
            "intent": "CAPTURE",
            "purchase_units": [
                {
                    "reference_id": order.number,
                    "amount": {
                        "currency_code": (order.currency or "USD").upper(),
                        "value": f"{int(order.total):.2f}",
                    },
                }
            ],
            "application_context": {
                "return_url": return_url,
                "cancel_url": cancel_url,
                "user_action": "PAY_NOW",
            },
        },
    )
    pp_order_id = str(payload.get("id") or "").strip()
    approve_url = ""
    for link in payload.get("links") or []:
        if isinstance(link, dict) and link.get("rel") == "approve":
            approve_url = str(link.get("href") or "").strip()
            break
    if not pp_order_id or not approve_url.startswith("https://"):
        raise PaymentsServiceError(
            "PayPal did not return a valid approval URL.",
            status_code=502,
            code="gateway_invalid_response",
        )
    return {
        "provider": "paypal",
        "paypalOrderId": pp_order_id,
        "checkoutUrl": approve_url,
    }


def initiate_storefront_checkout(*, data: dict, request_origin: str = "") -> dict:
    """Create a real storefront order + transaction and initiate the chosen payment flow."""
    method_code = normalize_method_code(data.get("paymentMethodCode") or "")
    method = PaymentMethod.objects.filter(code=method_code, enabled=True).first()
    if method is None:
        raise PaymentsServiceError(
            "Selected payment method is not available. Please choose another option.",
            status_code=422,
            code="method_unavailable",
        )

    raw_items = data.get("items") or []
    if not isinstance(raw_items, list) or not raw_items:
        raise PaymentsServiceError("Your cart is empty.", status_code=422, code="empty_cart")

    normalized_items = []
    subtotal = 0
    for item in raw_items:
        qty = max(1, min(99, int(item.get("qty") or 1)))
        unit_price, resolved_name, resolved_sku = _resolve_authoritative_unit_price(item)
        line_total = qty * unit_price
        subtotal += line_total
        normalized_items.append(
            {
                "productId": str(item.get("productId") or "")[:80],
                "name": resolved_name,
                "image": str(item.get("image") or "")[:500],
                "variant": str(item.get("variant") or "")[:120],
                "sku": resolved_sku,
                "qty": qty,
                "unitPrice": unit_price,
                "total": line_total,
            }
        )

    coupon_code = str(data.get("couponCode") or "").strip().upper()
    discount = 0
    applied_coupon_id = None
    if coupon_code:
        eval_result = evaluate_coupon(coupon_code, subtotal)
        if not eval_result.get("valid"):
            raise PaymentsServiceError(
                eval_result.get("error") or "Invalid coupon code.",
                status_code=422,
                code="invalid_coupon",
            )
        discount = int(eval_result.get("discountAmount") or 0)
        applied_coupon_id = eval_result["coupon"]["id"]

    shipping = max(0, min(100_000, int(data.get("shipping") or 0)))
    total = max(0, subtotal - discount + shipping)

    if method.min_amount > 0 and total < method.min_amount:
        raise PaymentsServiceError(
            f"{method.name} requires a minimum order of {method.min_amount}.",
            status_code=422,
            code="below_min_amount",
        )
    if method.max_amount > 0 and total > method.max_amount:
        raise PaymentsServiceError(
            f"{method.name} is available for orders up to {method.max_amount}.",
            status_code=422,
            code="above_max_amount",
        )

    allowed_currencies = (
        method.currencies if isinstance(method.currencies, list) and method.currencies else ["INR"]
    )
    requested_currency = str(data.get("currency") or allowed_currencies[0]).strip().upper()
    currency = (
        requested_currency if requested_currency in allowed_currencies else allowed_currencies[0]
    )

    customer = data.get("customer") or {}
    shipping_address = data.get("shippingAddress") or {}
    cust_name = str(customer.get("name") or shipping_address.get("fullName") or "").strip()
    cust_email = str(customer.get("email") or "").strip().lower()
    cust_phone = str(customer.get("phone") or shipping_address.get("phone") or "").strip()
    if not cust_name:
        raise PaymentsServiceError(
            "Customer name is required for checkout.", status_code=422, code="invalid_customer"
        )
    if not cust_email:
        safe_slug = re.sub(r"[^a-z0-9]+", "", cust_phone or uuid.uuid4().hex[:8])[:24] or "guest"
        cust_email = f"guest-{safe_slug}@checkout.local"

    delivery_estimate = str(data.get("deliveryEstimate") or "3-5 business days").strip()[:80]
    payment_reference = str(data.get("paymentReference") or "").strip()[:120]

    # Server-side delivery serviceability & city COD rule enforcement
    if LocationCountry.objects.exists():
        loc_settings = get_or_create_location_settings()
        if loc_settings.enforce_serviceability:
            verdict = evaluate_location_serviceability(
                {
                    "country": str(shipping_address.get("country") or "").strip(),
                    "state": str(shipping_address.get("state") or "").strip(),
                    "city": str(shipping_address.get("city") or "").strip(),
                    "postalCode": str(
                        shipping_address.get("postalCode")
                        or shipping_address.get("postal_code")
                        or shipping_address.get("zip")
                        or ""
                    ).strip(),
                }
            )
            if not verdict.get("serviceable") and loc_settings.block_checkout_outside_area:
                raise PaymentsServiceError(
                    verdict.get("comingSoonTitle")
                    or "We currently do not deliver to this location yet.",
                    status_code=422,
                    code="location_unavailable",
                )
            if (
                verdict.get("serviceable")
                and method.code == "cod"
                and loc_settings.enforce_city_cod_rule
                and not verdict.get("codAvailable")
            ):
                raise PaymentsServiceError(
                    "Cash on Delivery is not available in this city. "
                    "Please select a prepaid payment method.",
                    status_code=422,
                    code="cod_unavailable",
                )
            if verdict.get("serviceable") and verdict.get("deliveryDays"):
                delivery_estimate = str(verdict["deliveryDays"]).strip()[:80]

    with transaction.atomic():
        created = create_order(
            admin=None,
            payload={
                "customer": {"name": cust_name, "email": cust_email, "phone": cust_phone},
                "items": normalized_items,
                "paymentMethod": {"code": method.code, "label": method.name},
                "paymentStatus": PaymentStatus.PENDING,
                "currency": currency,
                "amounts": {"discount": discount, "shipping": shipping, "tax": 0},
                "shippingAddress": shipping_address,
                "billingAddress": shipping_address,
                "delivery": {"estimate": delivery_estimate},
            },
        )
        if applied_coupon_id:
            DiscountCoupon.objects.filter(id=applied_coupon_id).update(
                usage_count=F("usage_count") + 1
            )

        order = Order.objects.prefetch_related("items").get(id=created["id"])
        txn = PaymentTransaction.objects.select_for_update().filter(order=order).first()

        # Dispatch gateway flow inside atomic block so setup errors roll back cleanly
        if method.code == "razorpay":
            gateway_payload = _create_razorpay_order(method=method, order=order)
            if txn is not None:
                txn.charge_id = gateway_payload["razorpayOrderId"]
                txn.gateway_message = (
                    f"Razorpay order {gateway_payload['razorpayOrderId']} initiated"
                )
                txn.save(update_fields=["charge_id", "gateway_message", "updated_at"])
            return {
                "flow": "razorpay",
                "order": _serialize_storefront_order(
                    order, method=method, txn=txn, delivery_estimate=delivery_estimate
                ),
                "gateway": gateway_payload,
            }

        if method.code == "stripe":
            gateway_payload = _create_stripe_checkout_session(
                method=method,
                order=order,
                return_origin=str(data.get("returnOrigin") or request_origin),
            )
            if txn is not None:
                txn.charge_id = gateway_payload["sessionId"]
                txn.gateway_message = f"Stripe session {gateway_payload['sessionId']} initiated"
                txn.save(update_fields=["charge_id", "gateway_message", "updated_at"])
            return {
                "flow": "redirect",
                "redirectUrl": gateway_payload["checkoutUrl"],
                "order": _serialize_storefront_order(
                    order, method=method, txn=txn, delivery_estimate=delivery_estimate
                ),
                "gateway": gateway_payload,
            }

        if method.code == "paypal":
            gateway_payload = _create_paypal_order(
                method=method,
                order=order,
                return_origin=str(data.get("returnOrigin") or request_origin),
            )
            if txn is not None:
                txn.charge_id = gateway_payload["paypalOrderId"]
                txn.gateway_message = f"PayPal order {gateway_payload['paypalOrderId']} initiated"
                txn.save(update_fields=["charge_id", "gateway_message", "updated_at"])
            return {
                "flow": "redirect",
                "redirectUrl": gateway_payload["checkoutUrl"],
                "order": _serialize_storefront_order(
                    order, method=method, txn=txn, delivery_estimate=delivery_estimate
                ),
                "gateway": gateway_payload,
            }

        # Direct methods: COD, UPI Direct, Bank Transfer, or custom manual gateways
        if txn is not None and payment_reference:
            history = list(txn.history or [])
            history.append(
                {
                    "status": txn.status,
                    "note": f"Customer submitted payment reference: {payment_reference}",
                    "by": "Customer",
                    "at": timezone.now().isoformat(),
                }
            )
            txn.gateway_message = f"Ref: {payment_reference}"[:255]
            txn.history = history
            txn.save(update_fields=["gateway_message", "history", "updated_at"])

    invalidate_payments_cache()
    invalidate_ecommerce_cache()
    return {
        "flow": "direct",
        "order": _serialize_storefront_order(
            order, method=method, txn=txn, delivery_estimate=delivery_estimate
        ),
        "method": serialize_public_payment_method(method),
    }


def _finalize_verified_online_payment(
    *,
    order: Order,
    txn: PaymentTransaction,
    method: PaymentMethod,
    verified_charge_id: str,
    note: str,
) -> dict:
    now_iso = timezone.now().isoformat()
    order.payment_status = PaymentStatus.COMPLETED
    if order.status == OrderStatus.PENDING:
        order.status = OrderStatus.CONFIRMED
    order_history = list(order.history or [])
    order_history.append(
        {"status": order.status, "note": note[:500], "by": method.name, "at": now_iso}
    )
    order.history = order_history
    order.save(update_fields=["status", "payment_status", "history", "updated_at"])

    txn.charge_id = verified_charge_id[:80]
    txn.status = TransactionStatus.COMPLETED
    txn.gateway_message = note[:255]
    txn_history = list(txn.history or [])
    txn_history.append(
        {
            "status": TransactionStatus.COMPLETED,
            "note": note[:255],
            "by": method.name,
            "at": now_iso,
        }
    )
    txn.history = txn_history
    txn.save(update_fields=["charge_id", "status", "gateway_message", "history", "updated_at"])

    _sync_order_downstream(order)
    invalidate_payments_cache()
    invalidate_ecommerce_cache()
    return {
        "verified": True,
        "order": _serialize_storefront_order(order, method=method, txn=txn),
    }


def verify_razorpay_payment(
    *,
    order_ref: str,
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
) -> dict:
    """Verify Razorpay HMAC-SHA256 signature against stored order ID and mark order Paid."""
    if (
        not RAZORPAY_ID_RE.match(razorpay_order_id or "")
        or not RAZORPAY_ID_RE.match(razorpay_payment_id or "")
        or not (razorpay_signature or "").strip()
    ):
        raise PaymentsServiceError(
            "Invalid Razorpay verification payload.", status_code=422, code="invalid_payload"
        )

    with transaction.atomic():
        order = _resolve_order(order_ref, for_update=True)
        if order is None:
            raise PaymentsServiceError("Order not found.", status_code=404, code="not_found")
        txn = PaymentTransaction.objects.select_for_update().filter(order=order).first()
        if txn is None or txn.payment_method_code != "razorpay":
            raise PaymentsServiceError(
                "Razorpay transaction not found for this order.",
                status_code=404,
                code="txn_not_found",
            )
        method = PaymentMethod.objects.filter(code="razorpay").first()
        if method is None:
            raise PaymentsServiceError(
                "Razorpay payment method is not configured.",
                status_code=422,
                code="gateway_not_configured",
            )

        if txn.status == TransactionStatus.COMPLETED and txn.charge_id == razorpay_payment_id:
            return {
                "verified": True,
                "order": _serialize_storefront_order(order, method=method, txn=txn),
            }

        if txn.charge_id != razorpay_order_id:
            raise PaymentsServiceError(
                "Razorpay order ID does not match this order.",
                status_code=400,
                code="order_mismatch",
            )

        sec = method.secret_config if isinstance(method.secret_config, dict) else {}
        key_secret = decrypt_gateway_secret(str(sec.get("secret") or ""))
        if not key_secret:
            raise PaymentsServiceError(
                "Razorpay Key Secret is missing.", status_code=422, code="gateway_not_configured"
            )

        message = f"{razorpay_order_id}|{razorpay_payment_id}".encode()
        expected_sig = hmac.new(key_secret.encode(), message, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected_sig, razorpay_signature.strip().lower()):
            raise PaymentsServiceError(
                "Payment signature verification failed.",
                status_code=400,
                code="invalid_signature",
            )

        return _finalize_verified_online_payment(
            order=order,
            txn=txn,
            method=method,
            verified_charge_id=razorpay_payment_id,
            note=f"Razorpay payment verified ({razorpay_payment_id})",
        )


def verify_stripe_checkout(*, order_ref: str, session_id: str) -> dict:
    """Verify a Stripe Checkout Session directly with Stripe API and mark order Paid."""
    clean_session = str(session_id or "").strip()
    if not STRIPE_SESSION_ID_RE.match(clean_session):
        raise PaymentsServiceError(
            "Invalid Stripe session ID.", status_code=422, code="invalid_session"
        )

    with transaction.atomic():
        order = _resolve_order(order_ref, for_update=True)
        if order is None:
            raise PaymentsServiceError("Order not found.", status_code=404, code="not_found")
        txn = PaymentTransaction.objects.select_for_update().filter(order=order).first()
        if txn is None or txn.payment_method_code != "stripe":
            raise PaymentsServiceError(
                "Stripe transaction not found for this order.",
                status_code=404,
                code="txn_not_found",
            )
        method = PaymentMethod.objects.filter(code="stripe").first()
        if method is None:
            raise PaymentsServiceError(
                "Stripe payment method is not configured.",
                status_code=422,
                code="gateway_not_configured",
            )

        if txn.status == TransactionStatus.COMPLETED:
            if txn.charge_id == clean_session or f"session={clean_session}" in txn.gateway_message:
                return {
                    "verified": True,
                    "order": _serialize_storefront_order(order, method=method, txn=txn),
                }
            raise PaymentsServiceError(
                "Stripe session does not match this order.",
                status_code=400,
                code="session_mismatch",
            )

        if txn.charge_id != clean_session:
            raise PaymentsServiceError(
                "Stripe session does not match this order.",
                status_code=400,
                code="session_mismatch",
            )

        sec = method.secret_config if isinstance(method.secret_config, dict) else {}
        secret_key = decrypt_gateway_secret(str(sec.get("secretKey") or ""))
        if not secret_key:
            raise PaymentsServiceError(
                "Stripe Secret Key is missing.", status_code=422, code="gateway_not_configured"
            )

        session_data = _gateway_http_json(
            url=f"https://api.stripe.com/v1/checkout/sessions/{clean_session}",
            method="GET",
            headers={"Authorization": f"Bearer {secret_key}"},
        )
        if str(session_data.get("payment_status") or "").lower() != "paid":
            raise PaymentsServiceError(
                "Stripe payment has not been completed yet.",
                status_code=400,
                code="payment_not_paid",
            )

        expected_minor = max(50, int(order.total) * 100)
        amount_total = int(session_data.get("amount_total") or 0)
        if amount_total < expected_minor:
            raise PaymentsServiceError(
                "Stripe paid amount does not match the order total.",
                status_code=400,
                code="amount_mismatch",
            )

        payment_intent = str(session_data.get("payment_intent") or clean_session).strip()
        return _finalize_verified_online_payment(
            order=order,
            txn=txn,
            method=method,
            verified_charge_id=payment_intent,
            note=f"Stripe checkout verified (session={clean_session}, intent={payment_intent})",
        )


def verify_paypal_checkout(*, order_ref: str, paypal_order_id: str) -> dict:
    """Capture and verify a PayPal Orders v2 payment and mark order Paid."""
    clean_id = str(paypal_order_id or "").strip().upper()
    if not PAYPAL_ORDER_ID_RE.match(clean_id):
        raise PaymentsServiceError(
            "Invalid PayPal order ID.", status_code=422, code="invalid_paypal_order"
        )

    with transaction.atomic():
        order = _resolve_order(order_ref, for_update=True)
        if order is None:
            raise PaymentsServiceError("Order not found.", status_code=404, code="not_found")
        txn = PaymentTransaction.objects.select_for_update().filter(order=order).first()
        if txn is None or txn.payment_method_code != "paypal":
            raise PaymentsServiceError(
                "PayPal transaction not found for this order.",
                status_code=404,
                code="txn_not_found",
            )
        method = PaymentMethod.objects.filter(code="paypal").first()
        if method is None:
            raise PaymentsServiceError(
                "PayPal payment method is not configured.",
                status_code=422,
                code="gateway_not_configured",
            )

        if txn.status == TransactionStatus.COMPLETED:
            return {
                "verified": True,
                "order": _serialize_storefront_order(order, method=method, txn=txn),
            }

        if txn.charge_id.upper() != clean_id:
            raise PaymentsServiceError(
                "PayPal order does not match this order.",
                status_code=400,
                code="order_mismatch",
            )

        access_token = _get_paypal_access_token(method)
        capture_resp = _gateway_http_json(
            url=f"{_paypal_api_base(method)}/v2/checkout/orders/{clean_id}/capture",
            method="POST",
            headers={"Authorization": f"Bearer {access_token}"},
            json_body={},
        )
        if str(capture_resp.get("status") or "").upper() != "COMPLETED":
            raise PaymentsServiceError(
                "PayPal payment was not completed.",
                status_code=400,
                code="payment_not_paid",
            )

        return _finalize_verified_online_payment(
            order=order,
            txn=txn,
            method=method,
            verified_charge_id=clean_id,
            note=f"PayPal payment captured ({clean_id})",
        )
