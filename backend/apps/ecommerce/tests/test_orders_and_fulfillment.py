"""Unit tests for Orders, Customers, Incomplete Orders, Returns, Shipments, and Invoices."""

from __future__ import annotations

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.dashboard.models import SalesMetricEntry
from apps.ecommerce.sections.incomplete_orders import IncompleteOrder


class OrdersAndFulfillmentTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        session = claim_store_owner(
            name="Store Owner",
            email="owner@clothceiling.in",
            password="OwnerPassword123!",
            client_ip="127.0.0.1",
        )
        self.headers = {"HTTP_AUTHORIZATION": f"Bearer {session.token}"}

    def test_order_lifecycle_syncs_customer_invoice_shipment_and_dashboard(self):
        order_resp = self.client.post(
            "/api/admin/ecommerce/orders",
            {
                "customer": {
                    "name": "Aarav Sharma",
                    "email": "aarav@example.com",
                    "phone": "+91 98765 00001",
                },
                "paymentMethod": {"code": "upi", "label": "UPI"},
                "paymentStatus": "completed",
                "items": [
                    {
                        "name": "Linen Shirt",
                        "sku": "LIN-M-WHT",
                        "variant": "M / White",
                        "qty": 2,
                        "unitPrice": 1200,
                        "total": 2400,
                    }
                ],
                "amounts": {"discount": 100, "shipping": 80, "tax": 200},
                "delivery": {"courier": "BlueDart", "trackingNumber": "BD12345"},
            },
            format="json",
            **self.headers,
        )
        self.assertEqual(order_resp.status_code, 201)
        order = order_resp.json()
        order_id = order["id"]
        self.assertEqual(order["amounts"]["total"], 2580)

        # Customer auto-created with order count and spend
        customers = self.client.get("/api/admin/ecommerce/customers", **self.headers).json()["data"]
        self.assertEqual(len(customers), 1)
        self.assertEqual(customers[0]["ordersCount"], 1)
        self.assertEqual(customers[0]["totalSpent"], 2580)

        # Invoice & Shipment auto-created
        invoices = self.client.get("/api/admin/ecommerce/invoices", **self.headers).json()["data"]
        self.assertEqual(len(invoices), 1)
        self.assertEqual(invoices[0]["status"], "paid")

        shipments = self.client.get("/api/admin/ecommerce/shipments", **self.headers).json()["data"]
        self.assertEqual(len(shipments), 1)
        self.assertEqual(shipments[0]["courier"], "BlueDart")

        # Dashboard SalesMetricEntry synced automatically
        self.assertEqual(SalesMetricEntry.objects.count(), 1)
        summary = self.client.get("/api/admin/dashboard/summary", **self.headers).json()
        self.assertEqual(summary["tiles"][1]["value"], 1)

        # Valid forward transition: pending -> packed -> delivered
        packed = self.client.post(
            f"/api/admin/ecommerce/orders/{order_id}/status",
            {"status": "packed", "note": "Packed cleanly"},
            format="json",
            **self.headers,
        )
        self.assertEqual(packed.status_code, 200)
        self.assertEqual(packed.json()["status"], "packed")

        # Backwards transition rejected (packed -> pending)
        backward = self.client.post(
            f"/api/admin/ecommerce/orders/{order_id}/status",
            {"status": "pending"},
            format="json",
            **self.headers,
        )
        self.assertEqual(backward.status_code, 422)
        self.assertEqual(backward.json()["code"], "invalid_transition")

        # Cannot delete a packed order (financial record rule)
        del_blocked = self.client.delete(
            f"/api/admin/ecommerce/orders/{order_id}", **self.headers
        ).json()
        self.assertFalse(del_blocked["deleted"])
        self.assertEqual(del_blocked["code"], "not_deletable")

        # Order return workflow
        ret_resp = self.client.post(
            "/api/admin/ecommerce/returns",
            {"orderId": order_id, "reason": "Size too small"},
            format="json",
            **self.headers,
        )
        self.assertEqual(ret_resp.status_code, 201)
        ret_id = ret_resp.json()["id"]

        ret_refund = self.client.patch(
            f"/api/admin/ecommerce/returns/{ret_id}",
            {"status": "refunded", "adminNote": "UPI refund processed"},
            format="json",
            **self.headers,
        )
        self.assertEqual(ret_refund.status_code, 200)
        self.assertEqual(ret_refund.json()["status"], "refunded")

    def test_incomplete_orders_query_and_bulk_delete(self):
        rec = IncompleteOrder.objects.create(
            customer_name="Meera Nair",
            customer_email="meera@example.com",
            items=[
                {
                    "id": "1",
                    "name": "Cotton Kurta",
                    "variant": "M / Indigo",
                    "qty": 1,
                    "unitPrice": 1799,
                }
            ],
            amount=1799,
        )
        listed = self.client.get("/api/admin/ecommerce/incomplete-orders", **self.headers).json()
        self.assertEqual(listed["meta"]["total"], 1)

        deleted = self.client.post(
            "/api/admin/ecommerce/incomplete-orders/bulk-delete",
            {"ids": [str(rec.id), "00000000-0000-0000-0000-000000000000"]},
            format="json",
            **self.headers,
        ).json()
        self.assertEqual(deleted["deleted"], [str(rec.id)])
        self.assertEqual(len(deleted["failed"]), 1)
