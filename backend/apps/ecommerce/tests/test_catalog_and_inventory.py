"""Unit tests for Categories, Products, Product Prices, and Product Inventory sections."""

from __future__ import annotations

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner


class CatalogAndInventoryTests(TestCase):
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

    def test_categories_tree_and_delete_protection(self):
        # Unauthenticated request must fail with 401
        self.assertEqual(self.client.get("/api/admin/ecommerce/categories").status_code, 401)

        parent = self.client.post(
            "/api/admin/ecommerce/categories",
            {"name": "Shirts", "status": "active"},
            format="json",
            **self.headers,
        )
        self.assertEqual(parent.status_code, 201)
        parent_id = parent.json()["id"]

        child = self.client.post(
            "/api/admin/ecommerce/categories",
            {"name": "Linen Shirts", "parentId": parent_id, "status": "active"},
            format="json",
            **self.headers,
        )
        self.assertEqual(child.status_code, 201)
        child_id = child.json()["id"]

        tree = self.client.get("/api/admin/ecommerce/categories", **self.headers).json()["data"]
        self.assertEqual(len(tree), 2)
        self.assertEqual(tree[0]["depth"], 0)
        self.assertEqual(tree[1]["depth"], 1)

        # Cannot delete parent while child exists
        blocked = self.client.delete(
            f"/api/admin/ecommerce/categories/{parent_id}",
            **self.headers,
        ).json()
        self.assertFalse(blocked["deleted"])

        # Deleting child then parent succeeds
        self.assertTrue(
            self.client.delete(
                f"/api/admin/ecommerce/categories/{child_id}", **self.headers
            ).json()["deleted"]
        )
        self.assertTrue(
            self.client.delete(
                f"/api/admin/ecommerce/categories/{parent_id}", **self.headers
            ).json()["deleted"]
        )

    def test_products_crud_duplicate_import_prices_and_inventory(self):
        created = self.client.post(
            "/api/admin/ecommerce/products",
            {
                "name": "Linen Overshirt",
                "category": "Shirts",
                "status": "published",
                "variants": [
                    {
                        "sku": "LIN-M-WHT",
                        "options": {"size": "M", "color": "White"},
                        "price": 2400,
                        "salePrice": 1999,
                        "cost": 900,
                        "stock": 15,
                    }
                ],
            },
            format="json",
            **self.headers,
        )
        self.assertEqual(created.status_code, 201)
        product_id = created.json()["id"]
        variant_id = created.json()["variants"][0]["id"]

        # Duplicate creates a draft copy with unique slug & SKU
        dup = self.client.post(
            f"/api/admin/ecommerce/products/{product_id}/duplicate",
            {},
            format="json",
            **self.headers,
        )
        self.assertEqual(dup.status_code, 201)
        self.assertEqual(dup.json()["status"], "draft")
        self.assertNotEqual(dup.json()["variants"][0]["sku"], "LIN-M-WHT")

        # Bulk CSV import
        imported = self.client.post(
            "/api/admin/ecommerce/products/import",
            {
                "rows": [
                    {
                        "name": "Everyday Kurta",
                        "category": "Kurtas",
                        "status": "published",
                        "sku": "KUR-L-IND",
                        "price": 1800,
                        "cost": 700,
                        "stock": 4,
                    }
                ]
            },
            format="json",
            **self.headers,
        )
        self.assertEqual(imported.status_code, 201)
        self.assertEqual(imported.json()["imported"], 1)

        # Product Prices update & bulk adjustment
        price_list = self.client.get("/api/admin/ecommerce/prices", **self.headers).json()
        self.assertEqual(price_list["summary"]["totalVariants"], 3)

        price_patch = self.client.patch(
            f"/api/admin/ecommerce/prices/{variant_id}",
            {"price": 2500, "salePrice": 2100, "cost": 950},
            format="json",
            **self.headers,
        )
        self.assertEqual(price_patch.status_code, 200)
        self.assertEqual(price_patch.json()["price"], 2500)

        bulk_price = self.client.post(
            "/api/admin/ecommerce/prices/bulk-adjust",
            {"variantIds": [variant_id], "mode": "set_sale_discount", "percent": 20},
            format="json",
            **self.headers,
        )
        self.assertEqual(bulk_price.status_code, 200)
        self.assertEqual(bulk_price.json()["updated"], 1)

        # Product Inventory adjust + ledger + summary
        adj = self.client.post(
            f"/api/admin/ecommerce/inventory/{variant_id}/adjust",
            {"delta": 5, "reason": "restock", "note": "Fresh batch arrived"},
            format="json",
            **self.headers,
        )
        self.assertEqual(adj.status_code, 200)
        self.assertEqual(adj.json()["data"]["balanceAfter"], 20)

        movements = self.client.get(
            f"/api/admin/ecommerce/inventory/{variant_id}/movements", **self.headers
        ).json()["data"]
        self.assertEqual(len(movements), 1)
        self.assertEqual(movements[0]["type"], "restock")

        summary = self.client.get("/api/admin/ecommerce/inventory/summary", **self.headers).json()
        self.assertEqual(summary["totalSkus"], 3)
        self.assertGreaterEqual(summary["lowStockCount"], 1)

    def test_review_regressions_categories_seo_prices_and_csv(self):
        # Empty string parentId must coerce to None instead of 422
        top_cat = self.client.post(
            "/api/admin/ecommerce/categories",
            {"name": "Jackets", "parentId": "", "status": "active"},
            format="json",
            **self.headers,
        )
        self.assertEqual(top_cat.status_code, 201)
        self.assertIsNone(top_cat.json()["parentId"])

        # Reject unsafe javascript: image URLs
        unsafe_prod = self.client.post(
            "/api/admin/ecommerce/products",
            {
                "name": "Bad Image Item",
                "images": ["javascript:alert(1)"],
                "variants": [{"sku": "BAD-IMG-1", "price": 1000, "stock": 2}],
            },
            format="json",
            **self.headers,
        )
        self.assertEqual(unsafe_prod.status_code, 422)

        # Nested seo & pricing.cost must persist, and cost must survive edit when omitted
        prod = self.client.post(
            "/api/admin/ecommerce/products",
            {
                "name": "Indigo Chore Coat",
                "category": "Jackets",
                "status": "published",
                "seo": {
                    "title": "Indigo Chore Coat | ClothCeiling",
                    "description": "Heavyweight handloom indigo jacket.",
                },
                "pricing": {"cost": 850},
                "variants": [{"sku": "IND-L-BLU", "price": 2800, "stock": 9}],
            },
            format="json",
            **self.headers,
        )
        self.assertEqual(prod.status_code, 201)
        body = prod.json()
        self.assertEqual(body["seo"]["title"], "Indigo Chore Coat | ClothCeiling")
        self.assertEqual(body["variants"][0]["cost"], 850)

        prod_id = body["id"]
        var_id = body["variants"][0]["id"]
        edited = self.client.patch(
            f"/api/admin/ecommerce/products/{prod_id}",
            {
                "name": "Indigo Chore Coat v2",
                "variants": [{"id": var_id, "sku": "IND-L-BLU", "price": 2900, "stock": 8}],
            },
            format="json",
            **self.headers,
        )
        self.assertEqual(edited.status_code, 200)
        self.assertEqual(edited.json()["variants"][0]["cost"], 850)

        # Price summary must include averagePrice & avgMarginPercent and accept set_sale_percent
        prices = self.client.get("/api/admin/ecommerce/prices", **self.headers).json()
        self.assertIn("averagePrice", prices["summary"])
        self.assertIn("avgMarginPercent", prices["summary"])

        sale_bulk = self.client.post(
            "/api/admin/ecommerce/prices/bulk-adjust",
            {"variantIds": [var_id], "mode": "set_sale_percent", "percent": 15},
            format="json",
            **self.headers,
        )
        self.assertEqual(sale_bulk.status_code, 200)
        self.assertEqual(sale_bulk.json()["updated"], 1)

        # Bad numeric CSV row must return 422 rather than 500
        bad_csv = self.client.post(
            "/api/admin/ecommerce/products/import",
            {"rows": [{"name": "Broken Row", "sku": "BRK-1", "price": "not-a-number"}]},
            format="json",
            **self.headers,
        )
        self.assertEqual(bad_csv.status_code, 422)
