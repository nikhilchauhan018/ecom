"""End-to-end API, security, GPS reverse-geocode, waitlist, and checkout tests for Locations."""

from __future__ import annotations

from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.ecommerce.sections.products import Product, ProductVariant
from apps.locations.models import LocationWaitlistEntry


class LocationsApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.owner = claim_store_owner(
            name="Store Owner",
            email="locations-owner@example.com",
            password="StrongPassword!123",
            client_ip="127.0.0.1",
        )
        self.auth = {"HTTP_AUTHORIZATION": f"Bearer {self.owner.token}"}

    def _seed_hierarchy(self):
        c_resp = self.client.post(
            "/api/admin/locations/countries",
            {
                "name": "India",
                "code": "IN",
                "phoneCode": "+91",
                "currency": "INR",
                "status": "active",
            },
            format="json",
            **self.auth,
        )
        self.assertEqual(c_resp.status_code, 201, c_resp.content)
        country = c_resp.json()

        s_resp = self.client.post(
            "/api/admin/locations/states",
            {
                "countryId": country["id"],
                "name": "Maharashtra",
                "code": "MH",
                "status": "active",
            },
            format="json",
            **self.auth,
        )
        self.assertEqual(s_resp.status_code, 201, s_resp.content)
        state = s_resp.json()

        mum_resp = self.client.post(
            "/api/admin/locations/cities",
            {
                "countryId": country["id"],
                "stateId": state["id"],
                "name": "Mumbai",
                "pinPatterns": ["400001-400099", "401*"],
                "deliveryDays": "2-3 business days",
                "shippingFee": 0,
                "codAvailable": True,
                "status": "active",
            },
            format="json",
            **self.auth,
        )
        self.assertEqual(mum_resp.status_code, 201, mum_resp.content)
        mumbai = mum_resp.json()

        pun_resp = self.client.post(
            "/api/admin/locations/cities",
            {
                "countryId": country["id"],
                "stateId": state["id"],
                "name": "Pune",
                "pinPatterns": ["411*"],
                "deliveryDays": "3-4 business days",
                "shippingFee": 49,
                "codAvailable": False,
                "status": "coming_soon",
            },
            format="json",
            **self.auth,
        )
        self.assertEqual(pun_resp.status_code, 201, pun_resp.content)
        pune = pun_resp.json()

        return country, state, mumbai, pune

    def test_admin_endpoints_require_auth_and_public_config_hides_waitlist(self):
        for url in (
            "/api/admin/locations/countries",
            "/api/admin/locations/states",
            "/api/admin/locations/cities",
            "/api/admin/locations/rules",
        ):
            res = self.client.get(url)
            self.assertEqual(res.status_code, 401, url)

        self._seed_hierarchy()
        wl_resp = self.client.post(
            "/api/locations/waitlist",
            {
                "contact": "private-shopper@example.com",
                "country": "India",
                "countryCode": "IN",
                "state": "Rajasthan",
                "city": "Jaipur",
                "postalCode": "302001",
                "productName": "Linen Kurta",
            },
            format="json",
        )
        self.assertEqual(wl_resp.status_code, 201, wl_resp.content)
        self.assertEqual(wl_resp["Cache-Control"], "no-store")

        pub_resp = self.client.get("/api/locations/config")
        self.assertEqual(pub_resp.status_code, 200)
        body = pub_resp.json()
        self.assertEqual(len(body["countries"]), 1)
        self.assertEqual(len(body["cities"]), 2)
        self.assertNotIn("waitlist", body)
        self.assertNotIn("private-shopper@example.com", pub_resp.content.decode())

    def test_hierarchy_crud_delete_protection_and_bulk_city_updates(self):
        country, state, mumbai, pune = self._seed_hierarchy()

        # Duplicate ISO code rejected
        dup_resp = self.client.post(
            "/api/admin/locations/countries",
            {"name": "India Duplicate", "code": "in", "phoneCode": "+91", "status": "active"},
            format="json",
            **self.auth,
        )
        self.assertEqual(dup_resp.status_code, 422)

        # Delete protection: country with states & state with cities cannot be deleted
        del_country = self.client.delete(
            f"/api/admin/locations/countries/{country['id']}", **self.auth
        )
        self.assertEqual(del_country.status_code, 422)

        del_state = self.client.delete(f"/api/admin/locations/states/{state['id']}", **self.auth)
        self.assertEqual(del_state.status_code, 422)

        # Bulk update enables Pune and flips COD off on Mumbai
        bulk_resp = self.client.post(
            "/api/admin/locations/cities/bulk",
            {
                "ids": [mumbai["id"], pune["id"]],
                "patch": {"status": "active", "codAvailable": False},
            },
            format="json",
            **self.auth,
        )
        self.assertEqual(bulk_resp.status_code, 200, bulk_resp.content)
        self.assertEqual(bulk_resp.json()["updatedCount"], 2)

        # Verify updated via public check
        check_resp = self.client.post(
            "/api/locations/check",
            {"country": "IN", "city": "Pune"},
            format="json",
        )
        self.assertEqual(check_resp.status_code, 200)
        self.assertTrue(check_resp.json()["serviceable"])
        self.assertFalse(check_resp.json()["codAvailable"])

    def test_serviceability_pin_patterns_and_parent_state_cascading(self):
        _country, state, _mumbai, _pune = self._seed_hierarchy()

        # PIN range match without passing country
        pin_range = self.client.post(
            "/api/locations/check",
            {"postalCode": "400050"},
            format="json",
        )
        self.assertEqual(pin_range.status_code, 200)
        self.assertTrue(pin_range.json()["serviceable"])
        self.assertEqual(pin_range.json()["reason"], "pin_matched")
        self.assertEqual(pin_range.json()["city"]["name"], "Mumbai")

        # Wildcard match
        pin_wild = self.client.post(
            "/api/locations/check",
            {"postalCode": "401202"},
            format="json",
        )
        self.assertEqual(pin_wild.status_code, 200)
        self.assertTrue(pin_wild.json()["serviceable"])

        # Coming soon city returns custom interpolated headline
        coming = self.client.post(
            "/api/locations/check",
            {"country": "IN", "city": "Pune"},
            format="json",
        )
        self.assertEqual(coming.status_code, 200)
        self.assertFalse(coming.json()["serviceable"])
        self.assertEqual(coming.json()["reason"], "city_coming_soon")
        self.assertIn("Pune", coming.json()["comingSoonTitle"])

        # Toggling parent state off disables child active city automatically
        toggle_state = self.client.post(
            f"/api/admin/locations/states/{state['id']}/toggle",
            **self.auth,
        )
        self.assertEqual(toggle_state.status_code, 200)
        self.assertEqual(toggle_state.json()["status"], "coming_soon")

        blocked = self.client.post(
            "/api/locations/check",
            {"country": "IN", "city": "Mumbai"},
            format="json",
        )
        self.assertEqual(blocked.status_code, 200)
        self.assertFalse(blocked.json()["serviceable"])
        self.assertEqual(blocked.json()["reason"], "state_unavailable")

    @patch("apps.locations.services._fetch_nominatim_reverse")
    def test_gps_reverse_geocode_resolves_real_city_and_validates_coords(self, mock_nominatim):
        self._seed_hierarchy()
        mock_nominatim.return_value = {
            "display_name": "Bandra West, Mumbai, Maharashtra, 400050, India",
            "address": {
                "city": "Mumbai",
                "state": "Maharashtra",
                "postcode": "400050",
                "country": "India",
                "country_code": "in",
            },
        }

        res = self.client.post(
            "/api/locations/reverse-geocode",
            {"lat": 19.0596, "lng": 72.8295},
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res["Cache-Control"], "no-store")
        data = res.json()
        self.assertEqual(data["location"]["city"], "Mumbai")
        self.assertEqual(data["location"]["postalCode"], "400050")
        self.assertEqual(data["location"]["countryCode"], "IN")
        self.assertTrue(data["verdict"]["serviceable"])
        self.assertTrue(data["verdict"]["codAvailable"])

        # Out-of-range coordinates rejected with 422
        bad = self.client.post(
            "/api/locations/reverse-geocode",
            {"lat": 120.5, "lng": 72.8},
            format="json",
        )
        self.assertEqual(bad.status_code, 422)

    def test_waitlist_honeypot_and_one_click_admin_launch(self):
        self._seed_hierarchy()

        # Honeypot silently drops spam without creating a DB row
        spam = self.client.post(
            "/api/locations/waitlist",
            {
                "contact": "bot@spam.example",
                "country": "India",
                "city": "Jaipur",
                "website": "https://spam.example",
            },
            format="json",
        )
        self.assertEqual(spam.status_code, 201)
        self.assertEqual(LocationWaitlistEntry.objects.count(), 0)

        # Invalid contact rejected
        invalid = self.client.post(
            "/api/locations/waitlist",
            {"contact": "ab", "country": "India", "city": "Jaipur"},
            format="json",
        )
        self.assertEqual(invalid.status_code, 422)

        # Legitimate shopper request
        wl = self.client.post(
            "/api/locations/waitlist",
            {
                "contact": "jaipur-fan@example.com",
                "country": "India",
                "countryCode": "IN",
                "state": "Rajasthan",
                "city": "Jaipur",
                "postalCode": "302001",
            },
            format="json",
        )
        self.assertEqual(wl.status_code, 201)
        wl_id = wl.json()["id"]

        # 1-click launch activates Rajasthan & Jaipur and marks waitlist entry launched
        launch = self.client.post(
            f"/api/admin/locations/waitlist/{wl_id}/launch",
            **self.auth,
        )
        self.assertEqual(launch.status_code, 200, launch.content)
        self.assertEqual(launch.json()["city"]["name"], "Jaipur")
        self.assertEqual(launch.json()["city"]["status"], "active")

        rules_resp = self.client.get("/api/admin/locations/rules", **self.auth)
        self.assertEqual(rules_resp.status_code, 200)
        self.assertEqual(rules_resp.json()["waitlist"][0]["status"], "launched")

        # Jaipur is immediately serviceable now!
        check_jaipur = self.client.post(
            "/api/locations/check",
            {"country": "IN", "city": "Jaipur"},
            format="json",
        )
        self.assertEqual(check_jaipur.status_code, 200)
        self.assertTrue(check_jaipur.json()["serviceable"])

    def test_server_side_checkout_blocks_unserviceable_area_and_disallowed_cod(self):
        _country, _state, _mumbai, pune = self._seed_hierarchy()

        # Make Pune active but prepaid-only (codAvailable=False)
        toggle_pune = self.client.post(
            f"/api/admin/locations/cities/{pune['id']}/toggle",
            **self.auth,
        )
        self.assertEqual(toggle_pune.status_code, 200)

        product = Product.objects.create(
            name="Cotton Shirt",
            slug="cotton-shirt",
            category_name="Shirts",
        )
        ProductVariant.objects.create(
            product=product,
            sku="CTN-SHT-M",
            price=1200,
            sale_price=1200,
            stock=10,
        )

        # Enable COD and Bank Transfer payment methods
        for payload in (
            {
                "name": "Cash on Delivery",
                "code": "cod",
                "type": "offline",
                "enabled": True,
                "isDefault": True,
            },
            {
                "name": "Bank Transfer",
                "code": "bank_transfer",
                "type": "offline",
                "enabled": True,
            },
        ):
            r = self.client.post(
                "/api/admin/payments/methods",
                payload,
                format="json",
                **self.auth,
            )
            self.assertEqual(r.status_code, 201, r.content)

        def _payload(method_code: str, city: str, postal: str):
            return {
                "paymentMethodCode": method_code,
                "items": [
                    {"name": "Cotton Shirt", "sku": "CTN-SHT-M", "qty": 1, "unitPrice": 1200}
                ],
                "customer": {
                    "name": "Riya Patel",
                    "email": "riya@example.com",
                    "phone": "9876543210",
                },
                "shippingAddress": {
                    "fullName": "Riya Patel",
                    "line1": "10 Main St",
                    "city": city,
                    "state": "Maharashtra",
                    "postalCode": postal,
                    "country": "IN",
                    "phone": "9876543210",
                },
                "currency": "INR",
            }

        # 1. Non-serviceable city (Jaipur) is blocked server-side even if client bypasses UI
        blocked_city = self.client.post(
            "/api/payments/checkout/initiate",
            _payload("bank_transfer", "Jaipur", "302001"),
            format="json",
        )
        self.assertEqual(blocked_city.status_code, 422, blocked_city.content)
        self.assertEqual(blocked_city.json()["code"], "location_unavailable")

        # 2. Prepaid-only city (Pune) rejects COD server-side
        blocked_cod = self.client.post(
            "/api/payments/checkout/initiate",
            _payload("cod", "Pune", "411001"),
            format="json",
        )
        self.assertEqual(blocked_cod.status_code, 422, blocked_cod.content)
        self.assertEqual(blocked_cod.json()["code"], "cod_unavailable")

        # 3. Same prepaid-only city succeeds with prepaid method & attaches city delivery estimate
        ok_prepaid = self.client.post(
            "/api/payments/checkout/initiate",
            _payload("bank_transfer", "Pune", "411001"),
            format="json",
        )
        self.assertEqual(ok_prepaid.status_code, 201, ok_prepaid.content)
        self.assertEqual(ok_prepaid.json()["order"]["deliveryEstimate"], "3-4 business days")

    def test_seed_india_locations_endpoint_is_protected_and_idempotent(self):
        # Unauthenticated request rejected
        unauth = self.client.post("/api/admin/locations/seed-india")
        self.assertEqual(unauth.status_code, 401)

        # First call populates India + all 36 States/UTs + 150+ cities
        first = self.client.post("/api/admin/locations/seed-india", **self.auth)
        self.assertEqual(first.status_code, 200, first.content)
        stats1 = first.json()
        self.assertEqual(stats1["createdCountries"], 1)
        self.assertEqual(stats1["totalStates"], 36)
        self.assertGreaterEqual(stats1["totalCities"], 150)

        # Second call is 100% idempotent (0 duplicates)
        second = self.client.post("/api/admin/locations/seed-india", **self.auth)
        self.assertEqual(second.status_code, 200)
        stats2 = second.json()
        self.assertEqual(stats2["createdCountries"], 0)
        self.assertEqual(stats2["createdStates"], 0)
        self.assertEqual(stats2["createdCities"], 0)
        self.assertEqual(stats2["totalStates"], 36)

        # Spot-check real Indian PINs across North, South, East, West
        for pin, expected_city in (
            ("110001", "Delhi"),
            ("400050", "Mumbai"),
            ("560001", "Bengaluru"),
            ("226001", "Lucknow"),
            ("800001", "Patna"),
        ):
            chk = self.client.post("/api/locations/check", {"postalCode": pin}, format="json")
            self.assertEqual(chk.status_code, 200)
            self.assertTrue(chk.json()["serviceable"], pin)
            self.assertEqual(chk.json()["city"]["name"], expected_city)
