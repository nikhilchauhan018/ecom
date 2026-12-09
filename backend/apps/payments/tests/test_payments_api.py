"""Comprehensive API, security, financial integrity, and Order-sync tests for Payments."""

from __future__ import annotations

from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APITestCase

from apps.admin_auth.services import claim_store_owner
from apps.payments.models import PaymentMethod, PaymentTransaction
from apps.payments.services import decrypt_gateway_secret


@override_settings(
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
    REST_FRAMEWORK={
        "DEFAULT_AUTHENTICATION_CLASSES": [],
        "DEFAULT_PERMISSION_CLASSES": [],
        "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
        "DEFAULT_THROTTLE_RATES": {
            "health": "1000/min",
            "admin_status": "1000/min",
            "admin_auth_burst": "1000/min",
            "admin_authenticated": "1000/min",
        },
        "EXCEPTION_HANDLER": "apps.common.exceptions.custom_exception_handler",
        "UNAUTHENTICATED_USER": None,
    },
)
class PaymentsAPITestCase(APITestCase):
    def setUp(self):
        cache.clear()
        session = claim_store_owner(
            name="Payments Owner",
            email="payments-owner@clothceiling.test",
            password="StrongPaymentsPass!2026",
            client_ip="127.0.0.1",
        )
        self.auth_headers = {"HTTP_AUTHORIZATION": f"Bearer {session.token}"}

    # ------------------------------------------------------------------
    # Authentication & Access Control
    # ------------------------------------------------------------------

    def test_admin_endpoints_require_authentication(self):
        self.assertEqual(self.client.get("/api/admin/payments/transactions").status_code, 401)
        self.assertEqual(self.client.get("/api/admin/payments/methods").status_code, 401)
        self.assertEqual(
            self.client.post(
                "/api/admin/payments/methods", {"name": "Razorpay"}, format="json"
            ).status_code,
            401,
        )
        # Public storefront methods endpoint is intentionally open and read-only
        public_res = self.client.get("/api/payments/methods")
        self.assertEqual(public_res.status_code, 200)
        self.assertEqual(public_res.json()["data"], [])

    # ------------------------------------------------------------------
    # Payment Methods CRUD, Secret Write-Only Boundary & Default Guards
    # ------------------------------------------------------------------

    def test_payment_method_lifecycle_and_secret_write_only_encryption(self):
        raw_secret = "rzp_live_super_secret_98765"
        raw_webhook = "whsec_live_secret_12345"

        create_res = self.client.post(
            "/api/admin/payments/methods",
            {
                "name": "Razorpay",
                "code": "razorpay",
                "provider": "Razorpay Software Pvt Ltd",
                "type": "online",
                "mode": "live",
                "feePercent": 2.0,
                "fixedFee": 0,
                "minAmount": 100,
                "maxAmount": 500000,
                "currencies": ["INR"],
                "enabled": True,
                "isDefault": True,
                "config": {
                    "key": "rzp_live_public_key_123",
                    "secret": raw_secret,
                    "webhookSecret": raw_webhook,
                    "webhookUrl": "https://api.example.com/webhooks/razorpay",
                    "paymentAction": "capture",
                },
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(create_res.status_code, 201)
        self.assertEqual(create_res["Cache-Control"], "no-store")
        body = create_res.json()
        method_id = body["id"]

        # Verify raw secrets are NEVER returned in API response
        self.assertNotIn("secret", body["config"])
        self.assertNotIn("webhookSecret", body["config"])
        self.assertNotIn(raw_secret, create_res.content.decode("utf-8"))
        self.assertNotIn(raw_webhook, create_res.content.decode("utf-8"))
        self.assertTrue(body["config"]["hasSecret"])
        self.assertTrue(body["config"]["hasWebhookSecret"])
        self.assertEqual(body["config"]["key"], "rzp_live_public_key_123")

        # Verify secrets are encrypted at rest in DB and decryptable only server-side
        method_obj = PaymentMethod.objects.get(id=method_id)
        self.assertNotEqual(method_obj.secret_config["secret"], raw_secret)
        self.assertTrue(method_obj.secret_config["secret"].startswith("enc:v1:"))
        self.assertEqual(decrypt_gateway_secret(method_obj.secret_config["secret"]), raw_secret)
        self.assertEqual(
            decrypt_gateway_secret(method_obj.secret_config["webhookSecret"]), raw_webhook
        )

        # Updating public fields without re-sending secrets must preserve saved secrets
        patch_res = self.client.patch(
            f"/api/admin/payments/methods/{method_id}",
            {
                "description": "Updated Razorpay gateway",
                "config": {"key": "rzp_live_public_key_456"},
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(patch_res.status_code, 200)
        patched = patch_res.json()
        self.assertEqual(patched["config"]["key"], "rzp_live_public_key_456")
        self.assertTrue(patched["config"]["hasSecret"])
        self.assertTrue(patched["config"]["hasWebhookSecret"])
        self.assertNotIn(raw_secret, patch_res.content.decode("utf-8"))

        # Cannot disable or delete the current default payment method
        self.assertEqual(
            self.client.post(
                f"/api/admin/payments/methods/{method_id}/toggle", **self.auth_headers
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client.delete(
                f"/api/admin/payments/methods/{method_id}", **self.auth_headers
            ).status_code,
            422,
        )

        # Create a disabled offline method (COD); public endpoint only returns enabled Razorpay
        cod_res = self.client.post(
            "/api/admin/payments/methods",
            {
                "name": "Cash on Delivery",
                "code": "cod",
                "type": "offline",
                "enabled": False,
                "isDefault": False,
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(cod_res.status_code, 201)
        cod_id = cod_res.json()["id"]

        public_res = self.client.get("/api/payments/methods")
        self.assertEqual(public_res.status_code, 200)
        public_items = public_res.json()["data"]
        self.assertEqual(len(public_items), 1)
        self.assertEqual(public_items[0]["code"], "razorpay")
        # Storefront must never receive webhookUrl or secret flags
        self.assertNotIn("webhookUrl", public_items[0]["config"])
        self.assertNotIn("hasSecret", public_items[0]["config"])
        self.assertNotIn(raw_secret, public_res.content.decode("utf-8"))

        # Setting COD as default auto-enables COD and clears default from Razorpay
        default_res = self.client.post(
            f"/api/admin/payments/methods/{cod_id}/set-default", **self.auth_headers
        )
        self.assertEqual(default_res.status_code, 200)
        self.assertTrue(default_res.json()["isDefault"])
        self.assertTrue(default_res.json()["enabled"])

        # Now Razorpay can be toggled off and deleted
        toggle_res = self.client.post(
            f"/api/admin/payments/methods/{method_id}/toggle", **self.auth_headers
        )
        self.assertEqual(toggle_res.status_code, 200)
        self.assertFalse(toggle_res.json()["enabled"])

        del_res = self.client.delete(
            f"/api/admin/payments/methods/{method_id}", **self.auth_headers
        )
        self.assertEqual(del_res.status_code, 200)
        self.assertTrue(del_res.json()["deleted"])

    def test_payment_method_rejects_unsafe_urls_and_svg_logos(self):
        bad_webhook = self.client.post(
            "/api/admin/payments/methods",
            {
                "name": "Bad Webhook",
                "config": {"webhookUrl": "javascript:alert(1)"},
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bad_webhook.status_code, 422)

        bad_logo = self.client.post(
            "/api/admin/payments/methods",
            {
                "name": "Bad SVG Logo",
                "logoUrl": (
                    "data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+"
                ),
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bad_logo.status_code, 422)

    # ------------------------------------------------------------------
    # Transactions, Refunds, Bulk Actions & Ecommerce Order Cross-Sync
    # ------------------------------------------------------------------

    def test_order_creation_auto_syncs_transaction_and_refund_integrity(self):
        # Configure Razorpay with 2% fee so order transaction computes real fee
        self.client.post(
            "/api/admin/payments/methods",
            {
                "name": "Razorpay",
                "code": "razorpay",
                "type": "online",
                "feePercent": 2.0,
                "fixedFee": 0,
                "enabled": True,
                "isDefault": True,
            },
            format="json",
            **self.auth_headers,
        )

        # Create an Ecommerce order -> should automatically create a PaymentTransaction
        order_res = self.client.post(
            "/api/admin/ecommerce/orders",
            {
                "customer": {
                    "name": "Aarav Sharma",
                    "email": "aarav@example.com",
                    "phone": "+919876543210",
                },
                "paymentMethod": {"code": "razorpay", "label": "Razorpay"},
                "paymentStatus": "completed",
                "items": [{"name": "Silk Kurta", "qty": 2, "unitPrice": 1500}],
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(order_res.status_code, 201)
        order = order_res.json()

        # Verify transaction exists in Payments ledger with computed 2% fee (60 INR)
        list_res = self.client.get("/api/admin/payments/transactions", **self.auth_headers)
        self.assertEqual(list_res.status_code, 200)
        payload = list_res.json()
        self.assertEqual(payload["meta"]["total"], 1)
        txn = payload["data"][0]
        self.assertEqual(txn["orderId"], order["id"])
        self.assertEqual(txn["orderNumber"], order["number"])
        self.assertEqual(txn["amount"], 3000)
        self.assertEqual(txn["fee"], 60)
        self.assertEqual(txn["netAmount"], 2940)
        self.assertEqual(payload["summary"]["grossVolume"], 3000)
        self.assertEqual(payload["summary"]["netVolume"], 2940)

        # Detail lookup works by UUID and by human-readable code (TXN-1001)
        self.assertEqual(
            self.client.get(
                f"/api/admin/payments/transactions/{txn['code']}", **self.auth_headers
            ).status_code,
            200,
        )

        # Partial refund of 1000 -> partially_refunded (net = 3000 - 60 - 1000 = 1940)
        refund1 = self.client.post(
            f"/api/admin/payments/transactions/{txn['id']}/refund",
            {"amount": 1000, "reason": "Returned 1 piece"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(refund1.status_code, 200)
        r1_body = refund1.json()
        self.assertEqual(r1_body["status"], "partially_refunded")
        self.assertEqual(r1_body["refundedAmount"], 1000)
        self.assertEqual(r1_body["netAmount"], 1940)
        self.assertEqual(len(r1_body["refunds"]), 1)

        # Linked Ecommerce Order paymentStatus synced to partially_refunded
        order_after_r1 = self.client.get(
            f"/api/admin/ecommerce/orders/{order['id']}", **self.auth_headers
        ).json()
        self.assertEqual(order_after_r1["paymentStatus"], "partially_refunded")

        # Over-refund attempt (> remaining 2000) must be rejected with 422
        over_refund = self.client.post(
            f"/api/admin/payments/transactions/{txn['id']}/refund",
            {"amount": 2500, "reason": "Over-refund attempt"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(over_refund.status_code, 422)

        # Remaining full refund of 2000 -> refunded
        refund2 = self.client.post(
            f"/api/admin/payments/transactions/{txn['id']}/refund",
            {"amount": 2000, "reason": "Remaining refund"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(refund2.status_code, 200)
        self.assertEqual(refund2.json()["status"], "refunded")
        self.assertEqual(refund2.json()["refundedAmount"], 3000)
        self.assertEqual(refund2.json()["netAmount"], 0)

        # OrderFormOptions dynamically returns enabled DB payment methods
        opts = self.client.get(
            "/api/admin/ecommerce/orders/form-options", **self.auth_headers
        ).json()
        self.assertEqual([m["code"] for m in opts["paymentMethods"]], ["razorpay"])

    def test_transaction_status_bulk_operations_and_filtering(self):
        t1 = self.client.post(
            "/api/admin/payments/transactions",
            {
                "orderNumber": "ORD-2001",
                "customer": {"name": "Meera Nair", "email": "meera@example.com"},
                "paymentMethod": {"code": "upi", "label": "UPI"},
                "amount": 1200,
                "status": "pending",
            },
            format="json",
            **self.auth_headers,
        ).json()
        t2 = self.client.post(
            "/api/admin/payments/transactions",
            {
                "orderNumber": "ORD-2002",
                "customer": {"name": "Rohan Das", "email": "rohan@example.com"},
                "paymentMethod": {"code": "cod", "label": "COD"},
                "amount": 500,
                "status": "pending",
            },
            format="json",
            **self.auth_headers,
        ).json()

        # Cannot refund a pending transaction
        self.assertEqual(
            self.client.post(
                f"/api/admin/payments/transactions/{t1['id']}/refund",
                {"amount": 100},
                format="json",
                **self.auth_headers,
            ).status_code,
            422,
        )

        # Bulk mark completed
        bulk_res = self.client.post(
            "/api/admin/payments/transactions/bulk-status",
            {"ids": [t1["id"], t2["id"]], "status": "completed"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bulk_res.status_code, 200)
        self.assertEqual(len(bulk_res.json()["updated"]), 2)

        # Filter by method & min amount
        filtered = self.client.get(
            "/api/admin/payments/transactions?method=upi&amountMin=1000", **self.auth_headers
        ).json()
        self.assertEqual(filtered["meta"]["total"], 1)
        self.assertEqual(filtered["data"][0]["id"], t1["id"])

        # Mark failed resets fee and netAmount to 0
        fail_res = self.client.post(
            f"/api/admin/payments/transactions/{t2['id']}/status",
            {"status": "failed", "note": "Bank declined"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(fail_res.status_code, 200)
        self.assertEqual(fail_res.json()["netAmount"], 0)

        # Bulk delete both
        del_res = self.client.post(
            "/api/admin/payments/transactions/bulk-delete",
            {"ids": [t1["id"], t2["id"]]},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(len(del_res.json()["deleted"]), 2)
        self.assertEqual(PaymentTransaction.objects.count(), 0)

    def test_cumulative_order_refunds_sync_and_cap_remaining_balance(self):
        order_res = self.client.post(
            "/api/admin/ecommerce/orders",
            {
                "customer": {"name": "Kabir Mehta", "email": "kabir@example.com"},
                "paymentMethod": {"code": "upi", "label": "UPI"},
                "paymentStatus": "completed",
                "items": [{"name": "Linen Jacket", "qty": 1, "unitPrice": 2000}],
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(order_res.status_code, 201)
        order_id = order_res.json()["id"]

        # First partial refund from Orders endpoint (800 / 2000)
        r1 = self.client.post(
            f"/api/admin/ecommerce/orders/{order_id}/refund",
            {"amount": 800, "reason": "Sleeve repair"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.json()["paymentStatus"], "partially_refunded")

        # Over-refund exceeding remaining 1200 must be rejected with 422
        over = self.client.post(
            f"/api/admin/ecommerce/orders/{order_id}/refund",
            {"amount": 1500, "reason": "Too much"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(over.status_code, 422)

        # Second partial refund of exact remaining 1200 -> both Order & Transaction become refunded
        r2 = self.client.post(
            f"/api/admin/ecommerce/orders/{order_id}/refund",
            {"amount": 1200, "reason": "Remaining return"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json()["paymentStatus"], "refunded")

        txn = PaymentTransaction.objects.get(order_id=order_id)
        self.assertEqual(txn.status, "refunded")
        self.assertEqual(txn.refunded_amount, 2000)
        self.assertEqual(len(txn.refunds), 2)
