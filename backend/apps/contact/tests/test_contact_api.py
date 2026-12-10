"""Integration tests for Admin Contact Management and Public Storefront Contact APIs."""

from __future__ import annotations

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.contact.models import ContactMessage, ContactPriority, ContactStatus, ContactTopic
from apps.dashboard.models import AdminActivityLog, AdminNotification
from apps.ecommerce.sections.orders import Order


class ContactApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.owner_session = claim_store_owner(
            name="Store Owner",
            email="owner@clothceiling.test",
            password="StrongPass!2026",
            client_ip="127.0.0.1",
        )
        self.auth_headers = {"HTTP_AUTHORIZATION": f"Bearer {self.owner_session.token}"}

    def test_admin_contact_endpoints_require_authentication(self):
        self.assertEqual(self.client.get("/api/admin/contacts/").status_code, 401)
        self.assertEqual(self.client.get("/api/admin/contacts/unread-count").status_code, 401)
        self.assertEqual(self.client.get("/api/admin/contacts/settings").status_code, 401)
        self.assertEqual(
            self.client.patch("/api/admin/contacts/settings", {}, format="json").status_code,
            401,
        )
        self.assertEqual(
            self.client.post(
                "/api/admin/contacts/bulk-status",
                {"ids": ["MSG-1001"], "status": "read"},
                format="json",
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.post(
                "/api/admin/contacts/bulk-delete",
                {"ids": ["MSG-1001"]},
                format="json",
            ).status_code,
            401,
        )
        self.assertEqual(self.client.get("/api/admin/contacts/MSG-1001").status_code, 401)

    def test_public_submit_links_order_sets_priority_notifies_admin_and_returns_autoreply(self):
        order = Order.objects.create(
            order_seq=1042,
            number="#1042",
            customer_name="Ananya Verma",
            customer_email="ananya@example.com",
            subtotal=2499,
            total=2499,
        )

        # Configure support settings first
        settings_res = self.client.patch(
            "/api/admin/contacts/settings",
            {
                "supportEmail": "care@clothceiling.test",
                "phone": "+91 98765 43210",
                "whatsapp": "+91 98765 43210",
                "businessHours": "Mon-Sat, 9 AM - 7 PM",
                "responseSla": "Under 4 hours",
                "address": "Jaipur, Rajasthan",
                "autoReplyEnabled": True,
                "autoReplyMessage": "We got your message and are checking right away.",
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(settings_res.status_code, 200)
        self.assertEqual(settings_res["Cache-Control"], "no-store")

        # Public settings reflect saved channels
        pub_settings = self.client.get("/api/contact/settings")
        self.assertEqual(pub_settings.status_code, 200)
        self.assertEqual(pub_settings.data["supportEmail"], "care@clothceiling.test")
        self.assertEqual(pub_settings.data["responseSla"], "Under 4 hours")

        # Public submission with legacy alias "order" and matching order number
        submit_res = self.client.post(
            "/api/contact/messages",
            {
                "name": "Ananya Verma",
                "email": "Ananya@Example.com",
                "phone": "+91 98111 22334",
                "topic": "order",
                "orderNumber": "1042",
                "subject": "Delivery update needed",
                "message": "Hi team, please share the live courier tracking for my order.",
            },
            format="json",
        )
        self.assertEqual(submit_res.status_code, 201)
        self.assertEqual(submit_res["Cache-Control"], "no-store")
        self.assertEqual(submit_res.data["contact"]["id"], "MSG-1001")
        self.assertEqual(submit_res.data["contact"]["topic"], ContactTopic.ORDER_ISSUE)
        self.assertEqual(submit_res.data["contact"]["orderNumber"], "#1042")
        self.assertEqual(
            submit_res.data["autoReply"],
            "We got your message and are checking right away.",
        )
        self.assertEqual(submit_res.data["responseSla"], "Under 4 hours")
        # Public confirmation must never leak internal staff notes or source IP
        self.assertNotIn("notes", submit_res.data["contact"])
        self.assertNotIn("source_ip", submit_res.data["contact"])

        saved = ContactMessage.objects.get(code="MSG-1001")
        self.assertEqual(saved.priority, ContactPriority.HIGH)
        self.assertEqual(saved.order_id_ref, str(order.id))
        self.assertEqual(saved.status, ContactStatus.UNREAD)
        self.assertTrue(AdminNotification.objects.filter(reference_code="MSG-1001").exists())

    def test_public_submit_validation_and_honeypot_drop(self):
        bad_res = self.client.post(
            "/api/contact/messages",
            {
                "name": "A",
                "email": "not-an-email",
                "subject": "Hi",
                "message": "Short",
            },
            format="json",
        )
        self.assertEqual(bad_res.status_code, 422)

        # Honeypot filled by bot -> silently returns 201 without storing spam
        bot_res = self.client.post(
            "/api/contact/messages",
            {
                "name": "Spam Bot",
                "email": "bot@spam.example",
                "subject": "Buy links now",
                "message": "Automated spam content with enough length to pass validation.",
                "website": "https://spam.example",
            },
            format="json",
        )
        self.assertEqual(bot_res.status_code, 201)
        self.assertEqual(ContactMessage.objects.count(), 0)

    def test_admin_contact_lifecycle_list_open_reply_note_bulk_and_delete(self):
        # Create two customer inquiries
        res_a = self.client.post(
            "/api/contact/messages",
            {
                "name": "Rohan Mehta",
                "email": "rohan@example.com",
                "topic": "return_refund",
                "subject": "Size M exchange",
                "message": "Need to exchange kurta from Medium to Large size please.",
            },
            format="json",
        )
        res_b = self.client.post(
            "/api/contact/messages",
            {
                "name": "Meera Kapoor",
                "email": "meera@example.com",
                "topic": "general",
                "subject": "Fabric care instructions",
                "message": "Is the linen shirt machine washable in cold water?",
            },
            format="json",
        )
        code_a = res_a.data["contact"]["id"]
        code_b = res_b.data["contact"]["id"]

        # Unread count is 2
        unread_res = self.client.get("/api/admin/contacts/unread-count", **self.auth_headers)
        self.assertEqual(unread_res.status_code, 200)
        self.assertEqual(unread_res.data["unreadContactsCount"], 2)

        # List with summary and priority sorting
        list_res = self.client.get(
            "/api/admin/contacts/?sort=priority&order=desc",
            **self.auth_headers,
        )
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(list_res["Cache-Control"], "no-store")
        self.assertEqual(list_res.data["summary"]["total"], 2)
        self.assertEqual(list_res.data["summary"]["unread"], 2)
        self.assertEqual(list_res.data["summary"]["highPriorityOpen"], 1)
        self.assertEqual(list_res.data["data"][0]["id"], code_a)

        # Opening unread contact auto-marks it as read
        detail_res = self.client.get(f"/api/admin/contacts/{code_a}", **self.auth_headers)
        self.assertEqual(detail_res.status_code, 200)
        self.assertEqual(detail_res.data["status"], ContactStatus.READ)

        unread_after = self.client.get("/api/admin/contacts/unread-count", **self.auth_headers)
        self.assertEqual(unread_after.data["unreadContactsCount"], 1)

        # Update metadata
        patch_res = self.client.patch(
            f"/api/admin/contacts/{code_a}",
            {"priority": "normal", "topic": "product_query"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.data["priority"], ContactPriority.NORMAL)
        self.assertEqual(patch_res.data["topic"], ContactTopic.PRODUCT_QUERY)

        # Add internal staff note
        note_res = self.client.post(
            f"/api/admin/contacts/{code_a}/notes",
            {"text": "Verified inventory has Size L in stock."},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(note_res.status_code, 200)
        self.assertEqual(len(note_res.data["notes"]), 1)
        self.assertEqual(note_res.data["notes"][0]["by"], "Store Owner")

        # Reply and mark resolved
        reply_res = self.client.post(
            f"/api/admin/contacts/{code_a}/reply",
            {"message": "Exchange pickup scheduled for tomorrow.", "markResolved": True},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(reply_res.status_code, 200)
        self.assertEqual(reply_res.data["status"], ContactStatus.RESOLVED)
        self.assertEqual(len(reply_res.data["replies"]), 1)

        # Bulk status update on second message
        bulk_status_res = self.client.post(
            "/api/admin/contacts/bulk-status",
            {"ids": [code_b], "status": "spam"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bulk_status_res.status_code, 200)
        self.assertEqual(bulk_status_res.data["updated"], [code_b])

        # Single delete + bulk delete
        del_res = self.client.delete(f"/api/admin/contacts/{code_a}", **self.auth_headers)
        self.assertEqual(del_res.status_code, 200)
        self.assertTrue(del_res.data["deleted"])

        bulk_del_res = self.client.post(
            "/api/admin/contacts/bulk-delete",
            {"ids": [code_b]},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bulk_del_res.status_code, 200)
        self.assertEqual(bulk_del_res.data["deleted"], [code_b])
        self.assertEqual(ContactMessage.objects.count(), 0)
        self.assertTrue(AdminActivityLog.objects.filter(category="contact").exists())
