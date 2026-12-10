"""Integration and security tests for live storefront checkout & payment gateways."""

from __future__ import annotations

import hashlib
import hmac
from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.ecommerce.sections.discounts import DiscountCoupon, DiscountStatus, DiscountType
from apps.ecommerce.sections.orders import Order, OrderStatus, PaymentStatus
from apps.ecommerce.sections.products import Product, ProductVariant
from apps.payments.models import PaymentTransaction, TransactionStatus


class StorefrontCheckoutGatewaysTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.owner = claim_store_owner(
            name="Store Owner",
            email="checkout-owner@example.com",
            password="StrongPassword!123",
            client_ip="127.0.0.1",
        )
        self.auth = {"HTTP_AUTHORIZATION": f"Bearer {self.owner.token}"}

    def _create_method(self, payload: dict):
        resp = self.client.post(
            "/api/admin/payments/methods",
            payload,
            format="json",
            **self.auth,
        )
        self.assertEqual(resp.status_code, 201, resp.content)
        return resp.json()

    def _checkout_payload(self, payment_code: str, **overrides):
        base = {
            "paymentMethodCode": payment_code,
            "items": [
                {
                    "productId": "prod-linen-shirt",
                    "name": "Linen Overshirt",
                    "variant": "Olive / M",
                    "qty": 2,
                    "unitPrice": 1500,
                }
            ],
            "customer": {
                "name": "Aarav Sharma",
                "email": "aarav@example.com",
                "phone": "9876543210",
            },
            "shippingAddress": {
                "fullName": "Aarav Sharma",
                "line1": "22 MG Road",
                "city": "Bengaluru",
                "state": "Karnataka",
                "postalCode": "560001",
                "country": "India",
                "phone": "9876543210",
            },
            "currency": "INR",
            "returnOrigin": "http://localhost:3000",
        }
        base.update(overrides)
        return base

    def test_cod_upi_bank_checkout_enforces_db_pricing_and_coupons(self):
        # Create authoritative DB product variant (price 2000, client attempts to tamper with 100!)
        product = Product.objects.create(
            name="Merino Jacket",
            slug="merino-jacket",
            category_name="Outerwear",
        )
        ProductVariant.objects.create(
            product=product,
            sku="MRN-JKT-M",
            price=2000,
            sale_price=1800,
            stock=10,
        )
        DiscountCoupon.objects.create(
            code="SAVE10",
            name="10% Off",
            discount_type=DiscountType.PERCENTAGE,
            value=10,
            status=DiscountStatus.ACTIVE,
            usage_limit=50,
        )

        self._create_method(
            {
                "name": "Cash on Delivery",
                "code": "cod",
                "type": "offline",
                "enabled": True,
                "isDefault": True,
                "minAmount": 500,
                "maxAmount": 10000,
                "instructions": "Pay cash at doorstep.",
            }
        )
        self._create_method(
            {
                "name": "UPI Direct",
                "code": "upi",
                "type": "online",
                "enabled": True,
                "config": {"merchantVpa": "store@icici", "merchantName": "Cloth Ceiling"},
                "instructions": "Pay via any UPI app.",
            }
        )

        # Public methods endpoint lists both as ready without exposing secrets
        pub_resp = self.client.get("/api/payments/methods")
        self.assertEqual(pub_resp.status_code, 200)
        methods = pub_resp.json()["data"]
        self.assertEqual(len(methods), 2)
        self.assertTrue(all(m["credentialsReady"] for m in methods))

        # Client tampers unitPrice=100 for SKU MRN-JKT-M; server enforces 1800*2=3600 - 10% = 3240
        cod_resp = self.client.post(
            "/api/payments/checkout/initiate",
            self._checkout_payload(
                "cod",
                items=[
                    {
                        "name": "Merino Jacket",
                        "sku": "MRN-JKT-M",
                        "qty": 2,
                        "unitPrice": 100,
                    }
                ],
                couponCode="SAVE10",
            ),
            format="json",
        )
        self.assertEqual(cod_resp.status_code, 201)
        self.assertEqual(cod_resp["Cache-Control"], "no-store")
        body = cod_resp.json()
        self.assertEqual(body["flow"], "direct")
        self.assertEqual(body["order"]["subtotal"], 3600)
        self.assertEqual(body["order"]["discount"], 360)
        self.assertEqual(body["order"]["total"], 3240)
        self.assertEqual(body["order"]["paymentStatus"], PaymentStatus.PENDING)

        order = Order.objects.get(number=body["order"]["number"])
        txn = PaymentTransaction.objects.get(order=order)
        self.assertEqual(txn.amount, 3240)
        self.assertEqual(txn.status, TransactionStatus.PENDING)
        self.assertEqual(DiscountCoupon.objects.get(code="SAVE10").usage_count, 1)

        # UPI Direct with customer UTR reference
        upi_resp = self.client.post(
            "/api/payments/checkout/initiate",
            self._checkout_payload("upi", paymentReference="UTR432198765432"),
            format="json",
        )
        self.assertEqual(upi_resp.status_code, 201)
        upi_order = Order.objects.get(number=upi_resp.json()["order"]["number"])
        upi_txn = PaymentTransaction.objects.get(order=upi_order)
        self.assertIn("UTR432198765432", upi_txn.gateway_message)

        # Min/max limits enforced
        too_small = self.client.post(
            "/api/payments/checkout/initiate",
            self._checkout_payload(
                "cod",
                items=[{"name": "Socks", "qty": 1, "unitPrice": 200}],
            ),
            format="json",
        )
        self.assertEqual(too_small.status_code, 422)

    @patch("apps.payments.checkout._gateway_http_json")
    def test_razorpay_initiation_hmac_verification_and_forged_signature_rejection(self, mock_http):
        self._create_method(
            {
                "name": "Razorpay",
                "code": "razorpay",
                "type": "online",
                "mode": "sandbox",
                "enabled": True,
                "config": {
                    "key": "rzp_test_1234567890",
                    "secret": "rzp_secret_super_private",
                    "paymentAction": "capture",
                },
            }
        )
        mock_http.return_value = {"id": "order_RzpTest12345", "amount": 300000, "currency": "INR"}

        init_resp = self.client.post(
            "/api/payments/checkout/initiate",
            self._checkout_payload("razorpay"),
            format="json",
        )
        self.assertEqual(init_resp.status_code, 201)
        data = init_resp.json()
        self.assertEqual(data["flow"], "razorpay")
        self.assertEqual(data["gateway"]["keyId"], "rzp_test_1234567890")
        self.assertEqual(data["gateway"]["razorpayOrderId"], "order_RzpTest12345")
        self.assertNotIn("rzp_secret_super_private", str(data))

        order_num = data["order"]["number"]

        # Forged signature must fail and keep order unpaid
        bad_sig = self.client.post(
            "/api/payments/checkout/razorpay/verify",
            {
                "orderId": order_num,
                "razorpay_order_id": "order_RzpTest12345",
                "razorpay_payment_id": "pay_RzpFake999",
                "razorpay_signature": "0" * 64,
            },
            format="json",
        )
        self.assertEqual(bad_sig.status_code, 400)
        self.assertEqual(Order.objects.get(number=order_num).payment_status, PaymentStatus.PENDING)

        # Valid HMAC-SHA256 signature marks Order & Transaction completed/confirmed
        valid_sig = hmac.new(
            b"rzp_secret_super_private",
            b"order_RzpTest12345|pay_RzpLive777",
            hashlib.sha256,
        ).hexdigest()
        ok_verify = self.client.post(
            "/api/payments/checkout/razorpay/verify",
            {
                "orderId": order_num,
                "razorpay_order_id": "order_RzpTest12345",
                "razorpay_payment_id": "pay_RzpLive777",
                "razorpay_signature": valid_sig,
            },
            format="json",
        )
        self.assertEqual(ok_verify.status_code, 200)
        self.assertTrue(ok_verify.json()["verified"])
        order = Order.objects.get(number=order_num)
        self.assertEqual(order.payment_status, PaymentStatus.COMPLETED)
        self.assertEqual(order.status, OrderStatus.CONFIRMED)
        txn = PaymentTransaction.objects.get(order=order)
        self.assertEqual(txn.status, TransactionStatus.COMPLETED)
        self.assertEqual(txn.charge_id, "pay_RzpLive777")

    @patch("apps.payments.checkout._gateway_http_json")
    def test_stripe_session_creation_verification_and_replay_guards(self, mock_http):
        self._create_method(
            {
                "name": "Stripe",
                "code": "stripe",
                "type": "online",
                "mode": "sandbox",
                "enabled": True,
                "config": {
                    "publishableKey": "pk_test_abc123",
                    "secretKey": "sk_test_private_999",
                },
            }
        )
        mock_http.return_value = {
            "id": "cs_test_a1B2c3D4e5F6",
            "url": "https://checkout.stripe.com/c/pay/cs_test_a1B2c3D4e5F6",
        }

        init_resp = self.client.post(
            "/api/payments/checkout/initiate",
            self._checkout_payload("stripe", returnOrigin="https://evil.example.com"),
            format="json",
        )
        self.assertEqual(init_resp.status_code, 201)
        data = init_resp.json()
        self.assertEqual(data["flow"], "redirect")
        self.assertTrue(data["redirectUrl"].startswith("https://checkout.stripe.com/"))

        # Confirm untrusted returnOrigin was sanitized to localhost fallback (no open redirect)
        called_form = mock_http.call_args.kwargs["form_body"]
        self.assertTrue(
            called_form["success_url"].startswith("http://localhost:3000/checkout/success/")
        )

        order_num = data["order"]["number"]

        # Mismatched session rejected
        mismatch = self.client.post(
            "/api/payments/checkout/stripe/verify",
            {"orderId": order_num, "sessionId": "cs_test_wrongsession999"},
            format="json",
        )
        self.assertEqual(mismatch.status_code, 400)

        # Unpaid session rejected
        mock_http.return_value = {
            "id": "cs_test_a1B2c3D4e5F6",
            "payment_status": "unpaid",
            "amount_total": 300000,
        }
        unpaid = self.client.post(
            "/api/payments/checkout/stripe/verify",
            {"orderId": order_num, "sessionId": "cs_test_a1B2c3D4e5F6"},
            format="json",
        )
        self.assertEqual(unpaid.status_code, 400)

        # Paid session with matching amount succeeds
        mock_http.return_value = {
            "id": "cs_test_a1B2c3D4e5F6",
            "payment_status": "paid",
            "amount_total": 300000,
            "payment_intent": "pi_3StripeVerified123",
        }
        verified = self.client.post(
            "/api/payments/checkout/stripe/verify",
            {"orderId": order_num, "sessionId": "cs_test_a1B2c3D4e5F6"},
            format="json",
        )
        self.assertEqual(verified.status_code, 200)
        self.assertEqual(
            Order.objects.get(number=order_num).payment_status, PaymentStatus.COMPLETED
        )

        # Forged session ID on already-paid order must STILL be rejected
        forged_after = self.client.post(
            "/api/payments/checkout/stripe/verify",
            {"orderId": order_num, "sessionId": "cs_test_attacker999"},
            format="json",
        )
        self.assertEqual(forged_after.status_code, 400)

    def test_unconfigured_razorpay_marks_credentials_not_ready_and_rolls_back_order(self):
        self._create_method(
            {
                "name": "Razorpay",
                "code": "razorpay",
                "type": "online",
                "enabled": True,
                "config": {},
            }
        )
        pub_resp = self.client.get("/api/payments/methods")
        self.assertFalse(pub_resp.json()["data"][0]["credentialsReady"])

        init_resp = self.client.post(
            "/api/payments/checkout/initiate",
            self._checkout_payload("razorpay"),
            format="json",
        )
        self.assertEqual(init_resp.status_code, 422)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(PaymentTransaction.objects.count(), 0)
