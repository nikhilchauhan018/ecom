"""Integration and security tests for Admin & Public Newsletters APIs."""

from __future__ import annotations

from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.dashboard.models import AdminActivityLog
from apps.newsletters.models import NewsletterCampaign, NewsletterSubscriber


class NewslettersAPITests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.owner_session = claim_store_owner(
            name="Newsletters Admin",
            email="newsletters-owner@example.com",
            password="StrongPassword!123",
            client_ip="127.0.0.1",
        )
        self.auth_headers = {"HTTP_AUTHORIZATION": f"Bearer {self.owner_session.token}"}

    def _add_subscriber(
        self,
        email: str,
        *,
        name: str = "Shopper",
        status: str = "subscribed",
        source: str = "footer_form",
        tags=None,
    ):
        return self.client.post(
            "/api/admin/newsletters/subscribers",
            {
                "email": email,
                "name": name,
                "status": status,
                "source": source,
                "tags": tags if tags is not None else [],
            },
            format="json",
            **self.auth_headers,
        )

    def test_admin_endpoints_require_auth_while_public_config_and_optin_stay_open(self):
        self.assertEqual(self.client.get("/api/admin/newsletters/subscribers").status_code, 401)
        self.assertEqual(self.client.get("/api/admin/newsletters/campaigns").status_code, 401)
        self.assertEqual(self.client.get("/api/admin/newsletters/settings").status_code, 401)
        self.assertEqual(
            self.client.post(
                "/api/admin/newsletters/subscribers",
                {"email": "unauth@example.com"},
                format="json",
            ).status_code,
            401,
        )

        # Public config returns only safe storefront fields (never replyToEmail/footerAddress)
        cfg_res = self.client.get("/api/newsletters/config")
        self.assertEqual(cfg_res.status_code, 200)
        self.assertIn("signupHeading", cfg_res.data)
        self.assertIn("doubleOptIn", cfg_res.data)
        self.assertNotIn("replyToEmail", cfg_res.data)
        self.assertNotIn("footerAddress", cfg_res.data)

        # Public subscribe creates subscriber and returns Cache-Control: no-store
        sub_res = self.client.post(
            "/api/newsletters/subscribe",
            {"email": "Riya@Example.com", "name": "Riya", "source": "footer_form"},
            format="json",
        )
        self.assertEqual(sub_res.status_code, 200)
        self.assertEqual(sub_res["Cache-Control"], "no-store")
        self.assertTrue(sub_res.data["subscribed"])
        self.assertFalse(sub_res.data["alreadySubscribed"])
        self.assertEqual(NewsletterSubscriber.objects.filter(email="riya@example.com").count(), 1)

        # Honeypot drops bots silently without inserting DB rows
        bot_res = self.client.post(
            "/api/newsletters/subscribe",
            {"email": "bot@spam.example", "website": "https://spam.example"},
            format="json",
        )
        self.assertEqual(bot_res.status_code, 200)
        self.assertEqual(NewsletterSubscriber.objects.filter(email="bot@spam.example").count(), 0)

        # Public unsubscribe updates status and never leaks non-existent email status
        unsub_res = self.client.post(
            "/api/newsletters/unsubscribe",
            {"email": "riya@example.com"},
            format="json",
        )
        self.assertEqual(unsub_res.status_code, 200)
        self.assertTrue(unsub_res.data["unsubscribed"])
        self.assertEqual(
            NewsletterSubscriber.objects.get(email="riya@example.com").status,
            "unsubscribed",
        )
        ghost_res = self.client.post(
            "/api/newsletters/unsubscribe",
            {"email": "nobody@example.com"},
            format="json",
        )
        self.assertEqual(ghost_res.status_code, 200)
        self.assertTrue(ghost_res.data["unsubscribed"])

    def test_subscribers_crud_filters_sorting_bulk_actions_and_double_opt_in(self):
        s1 = self._add_subscriber(
            "aanya@example.com",
            name="Aanya Sharma",
            source="checkout_optin",
            tags="VIP, Repeat Buyer, vip",
        )
        self.assertEqual(s1.status_code, 201)
        self.assertEqual(s1["Cache-Control"], "no-store")
        self.assertEqual(s1.data["tags"], ["vip", "repeat-buyer"])
        s1_id = s1.data["id"]

        # Duplicate email rejected
        dup = self._add_subscriber("AANYA@example.com")
        self.assertEqual(dup.status_code, 422)

        s2_id = self._add_subscriber(
            "kabir@example.com",
            name="Kabir Patel",
            status="pending",
            source="welcome_popup",
            tags=["linen"],
        ).data["id"]
        s3_id = self._add_subscriber(
            "meera@example.com",
            name="Meera Nair",
            status="bounced",
            source="manual_import",
        ).data["id"]

        # Update subscriber
        upd = self.client.patch(
            f"/api/admin/newsletters/subscribers/{s2_id}",
            {
                "email": "kabir@example.com",
                "name": "Kabir P.",
                "status": "subscribed",
                "source": "welcome_popup",
                "tags": ["linen", "early-access"],
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.data["status"], "subscribed")
        self.assertEqual(upd.data["tags"], ["linen", "early-access"])

        # Toggle subscribed -> unsubscribed
        tog = self.client.post(
            f"/api/admin/newsletters/subscribers/{s2_id}/toggle",
            **self.auth_headers,
        )
        self.assertEqual(tog.status_code, 200)
        self.assertEqual(tog.data["status"], "unsubscribed")

        # List with search, filters, pagination & summary
        lst = self.client.get(
            "/api/admin/newsletters/subscribers?search=vip&source=checkout_optin&sort=email&dir=asc",
            **self.auth_headers,
        )
        self.assertEqual(lst.status_code, 200)
        self.assertEqual([r["id"] for r in lst.data["data"]], [s1_id])
        self.assertEqual(lst.data["summary"]["totalSubscribers"], 3)
        self.assertEqual(lst.data["summary"]["active"], 1)
        self.assertEqual(lst.data["summary"]["unsubscribed"], 1)
        self.assertEqual(lst.data["summary"]["bounced"], 1)

        # Bulk status update & bulk delete
        bst = self.client.post(
            "/api/admin/newsletters/subscribers/bulk-status",
            {"ids": [s2_id, s3_id], "status": "subscribed"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bst.status_code, 200)
        self.assertEqual(bst.data["updatedCount"], 2)

        bdel = self.client.post(
            "/api/admin/newsletters/subscribers/bulk-delete",
            {"ids": [s3_id]},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bdel.status_code, 200)
        self.assertEqual(bdel.data["deletedCount"], 1)

        # Update settings with doubleOptIn=True + welcomeDiscountCode
        cfg_patch = self.client.patch(
            "/api/admin/newsletters/settings",
            {
                "senderName": "Atelier India",
                "replyToEmail": "care@atelier.in",
                "signupHeading": "Get 10% off your first edit",
                "signupSubtitle": "Early access to seasonal linen drops.",
                "welcomeDiscountCode": "welcome10",
                "doubleOptIn": True,
                "sendWelcomeEmail": True,
                "checkoutOptInDefault": True,
                "footerAddress": "Mumbai, IN",
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(cfg_patch.status_code, 200)
        self.assertEqual(cfg_patch.data["welcomeDiscountCode"], "WELCOME10")

        # Public subscribe now creates PENDING subscriber and returns welcome code
        pub_doi = self.client.post(
            "/api/newsletters/subscribe",
            {"email": "optin@example.com", "source": "manual_import"},
            format="json",
        )
        self.assertEqual(pub_doi.status_code, 200)
        self.assertTrue(pub_doi.data["pendingConfirmation"])
        self.assertEqual(pub_doi.data["welcomeDiscountCode"], "WELCOME10")
        created_sub = NewsletterSubscriber.objects.get(email="optin@example.com")
        self.assertEqual(created_sub.status, "pending")
        # Public caller cannot spoof admin-only source "manual_import"
        self.assertEqual(created_sub.source, "footer_form")

    def test_campaigns_segments_scheduling_send_duplicate_and_validation(self):
        self._add_subscriber("vip1@example.com", source="checkout_optin", tags=["vip"])
        self._add_subscriber("vip2@example.com", source="footer_form", tags=["repeat"])
        old_sub = self._add_subscriber("old@example.com", source="footer_form", tags=["linen"]).data
        NewsletterSubscriber.objects.filter(id=old_sub["id"]).update(
            subscribed_at=timezone.now() - timedelta(days=45)
        )
        self._add_subscriber("unsub@example.com", status="unsubscribed", tags=["vip"])

        # Reject unsafe javascript: CTA URL and scheduled without scheduledAt
        bad_url = self.client.post(
            "/api/admin/newsletters/campaigns",
            {
                "subject": "Winter Linen Edit",
                "body": "Explore breathable heavyweight linen essentials crafted for layering.",
                "ctaUrl": "javascript:alert(1)",
                "status": "draft",
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bad_url.status_code, 422)

        bad_sched = self.client.post(
            "/api/admin/newsletters/campaigns",
            {
                "subject": "Winter Linen Edit",
                "body": "Explore breathable heavyweight linen essentials crafted for layering.",
                "status": "scheduled",
                "scheduledAt": "",
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bad_sched.status_code, 422)

        # Create valid scheduled campaign for vip_tag segment
        sched_res = self.client.post(
            "/api/admin/newsletters/campaigns",
            {
                "subject": "VIP Winter Linen Preview",
                "previewText": "Early access for VIP members",
                "segment": "vip_tag",
                "body": (
                    "Explore breathable heavyweight linen essentials crafted for winter layering."
                ),
                "ctaLabel": "Shop Preview",
                "ctaUrl": "/shop?category=new-arrivals",
                "couponCode": "vip15",
                "status": "scheduled",
                "scheduledAt": "2026-12-25T10:30",
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(sched_res.status_code, 201)
        self.assertEqual(sched_res.data["couponCode"], "VIP15")
        self.assertEqual(sched_res.data["status"], "scheduled")
        camp_id = sched_res.data["id"]

        # Context endpoint returns campaign + subscribers + settings
        ctx = self.client.get(
            f"/api/admin/newsletters/campaigns/context?id={camp_id}",
            **self.auth_headers,
        )
        self.assertEqual(ctx.status_code, 200)
        self.assertEqual(ctx.data["campaign"]["id"], camp_id)
        self.assertEqual(len(ctx.data["subscribers"]), 4)

        # Send campaign now -> matches exactly 2 active VIP/repeat subscribers
        send_res = self.client.post(
            f"/api/admin/newsletters/campaigns/{camp_id}/send",
            **self.auth_headers,
        )
        self.assertEqual(send_res.status_code, 200)
        self.assertEqual(send_res.data["status"], "sent")
        self.assertEqual(send_res.data["recipientsCount"], 2)
        self.assertTrue(bool(send_res.data["sentAt"]))

        # Re-sending or editing a sent campaign is rejected with 422
        self.assertEqual(
            self.client.post(
                f"/api/admin/newsletters/campaigns/{camp_id}/send",
                **self.auth_headers,
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/admin/newsletters/campaigns/{camp_id}",
                {
                    "subject": "Attempted Edit",
                    "body": "Trying to edit an already delivered email campaign should fail.",
                    "status": "draft",
                },
                format="json",
                **self.auth_headers,
            ).status_code,
            422,
        )

        # Duplicate creates a fresh draft copy
        dup_res = self.client.post(
            f"/api/admin/newsletters/campaigns/{camp_id}/duplicate",
            **self.auth_headers,
        )
        self.assertEqual(dup_res.status_code, 201)
        self.assertEqual(dup_res.data["status"], "draft")
        self.assertEqual(dup_res.data["recipientsCount"], 0)
        self.assertTrue(dup_res.data["subject"].endswith("(Copy)"))

        # Delete copy succeeds
        del_res = self.client.delete(
            f"/api/admin/newsletters/campaigns/{dup_res.data['id']}",
            **self.auth_headers,
        )
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(NewsletterCampaign.objects.count(), 1)
        self.assertGreaterEqual(AdminActivityLog.objects.count(), 7)
