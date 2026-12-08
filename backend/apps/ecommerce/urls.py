"""Protected Admin Ecommerce API routes (/api/admin/ecommerce/*)."""

from django.urls import re_path

from apps.ecommerce.sections.categories import CategoryDetailView, CategoryListCreateView
from apps.ecommerce.sections.customers import CustomerDetailView, CustomerListCreateView
from apps.ecommerce.sections.discounts import DiscountDetailView, DiscountListCreateView
from apps.ecommerce.sections.incomplete_orders import (
    IncompleteOrderBulkDeleteView,
    IncompleteOrderDetailView,
    IncompleteOrderListView,
)
from apps.ecommerce.sections.invoices import InvoiceDetailView, InvoiceListView
from apps.ecommerce.sections.order_returns import OrderReturnDetailView, OrderReturnListCreateView
from apps.ecommerce.sections.orders import (
    OrderBulkDeleteView,
    OrderBulkStatusView,
    OrderCountsView,
    OrderDetailView,
    OrderFormOptionsView,
    OrderListCreateView,
    OrderNoteView,
    OrderRefundView,
    OrderStatusUpdateView,
)
from apps.ecommerce.sections.product_inventory import (
    InventoryAdjustView,
    InventoryBulkUpdateView,
    InventoryListView,
    InventorySettingsView,
    InventorySummaryView,
    StockMovementListView,
)
from apps.ecommerce.sections.product_prices import (
    BulkPriceAdjustView,
    ProductPriceListView,
    VariantPriceUpdateView,
)
from apps.ecommerce.sections.products import (
    ProductCategoryNamesView,
    ProductDetailView,
    ProductDuplicateView,
    ProductImportView,
    ProductListCreateView,
)
from apps.ecommerce.sections.reviews import ReviewAdminDetailView, ReviewAdminListView
from apps.ecommerce.sections.shipments import ShipmentDetailView, ShipmentListView
from apps.ecommerce.sections.shipping import (
    ShippingMetadataView,
    ShippingMethodDetailView,
    ShippingMethodListCreateView,
)

UUID_PAT = r"[0-9a-f-]{36}"

urlpatterns = [
    # Categories
    re_path(r"^categories/?$", CategoryListCreateView.as_view(), name="ecom-categories"),
    re_path(
        rf"^categories/(?P<category_id>{UUID_PAT})/?$",
        CategoryDetailView.as_view(),
        name="ecom-category-detail",
    ),
    # Products
    re_path(
        r"^products/categories/?$",
        ProductCategoryNamesView.as_view(),
        name="ecom-product-categories",
    ),
    re_path(r"^products/import/?$", ProductImportView.as_view(), name="ecom-products-import"),
    re_path(r"^products/?$", ProductListCreateView.as_view(), name="ecom-products"),
    re_path(
        rf"^products/(?P<product_id>{UUID_PAT})/duplicate/?$",
        ProductDuplicateView.as_view(),
        name="ecom-product-duplicate",
    ),
    re_path(
        rf"^products/(?P<product_id>{UUID_PAT})/?$",
        ProductDetailView.as_view(),
        name="ecom-product-detail",
    ),
    # Product Prices
    re_path(r"^prices/bulk-adjust/?$", BulkPriceAdjustView.as_view(), name="ecom-prices-bulk"),
    re_path(r"^prices/?$", ProductPriceListView.as_view(), name="ecom-prices"),
    re_path(
        rf"^prices/(?P<variant_id>{UUID_PAT})/?$",
        VariantPriceUpdateView.as_view(),
        name="ecom-price-detail",
    ),
    # Product Inventory
    re_path(
        r"^inventory/summary/?$", InventorySummaryView.as_view(), name="ecom-inventory-summary"
    ),
    re_path(
        r"^inventory/settings/?$", InventorySettingsView.as_view(), name="ecom-inventory-settings"
    ),
    re_path(
        r"^inventory/bulk-update/?$", InventoryBulkUpdateView.as_view(), name="ecom-inventory-bulk"
    ),
    re_path(r"^inventory/?$", InventoryListView.as_view(), name="ecom-inventory"),
    re_path(
        rf"^inventory/(?P<variant_id>{UUID_PAT})/adjust/?$",
        InventoryAdjustView.as_view(),
        name="ecom-inventory-adjust",
    ),
    re_path(
        rf"^inventory/(?P<variant_id>{UUID_PAT})/movements/?$",
        StockMovementListView.as_view(),
        name="ecom-inventory-movements",
    ),
    # Customers
    re_path(r"^customers/?$", CustomerListCreateView.as_view(), name="ecom-customers"),
    re_path(
        rf"^customers/(?P<customer_id>{UUID_PAT})/?$",
        CustomerDetailView.as_view(),
        name="ecom-customer-detail",
    ),
    # Orders
    re_path(r"^orders/counts/?$", OrderCountsView.as_view(), name="ecom-orders-counts"),
    re_path(r"^orders/form-options/?$", OrderFormOptionsView.as_view(), name="ecom-orders-options"),
    re_path(
        r"^orders/bulk-status/?$", OrderBulkStatusView.as_view(), name="ecom-orders-bulk-status"
    ),
    re_path(
        r"^orders/bulk-delete/?$", OrderBulkDeleteView.as_view(), name="ecom-orders-bulk-delete"
    ),
    re_path(r"^orders/?$", OrderListCreateView.as_view(), name="ecom-orders"),
    re_path(
        rf"^orders/(?P<order_id>{UUID_PAT})/status/?$",
        OrderStatusUpdateView.as_view(),
        name="ecom-order-status",
    ),
    re_path(
        rf"^orders/(?P<order_id>{UUID_PAT})/refund/?$",
        OrderRefundView.as_view(),
        name="ecom-order-refund",
    ),
    re_path(
        rf"^orders/(?P<order_id>{UUID_PAT})/notes/?$",
        OrderNoteView.as_view(),
        name="ecom-order-notes",
    ),
    re_path(
        rf"^orders/(?P<order_id>{UUID_PAT})/?$",
        OrderDetailView.as_view(),
        name="ecom-order-detail",
    ),
    # Incomplete Orders
    re_path(
        r"^incomplete-orders/bulk-delete/?$",
        IncompleteOrderBulkDeleteView.as_view(),
        name="ecom-incomplete-orders-bulk-delete",
    ),
    re_path(
        r"^incomplete-orders/?$", IncompleteOrderListView.as_view(), name="ecom-incomplete-orders"
    ),
    re_path(
        rf"^incomplete-orders/(?P<record_id>{UUID_PAT})/?$",
        IncompleteOrderDetailView.as_view(),
        name="ecom-incomplete-order-detail",
    ),
    # Order Returns
    re_path(r"^returns/?$", OrderReturnListCreateView.as_view(), name="ecom-returns"),
    re_path(
        rf"^returns/(?P<return_id>{UUID_PAT})/?$",
        OrderReturnDetailView.as_view(),
        name="ecom-return-detail",
    ),
    # Shipments
    re_path(r"^shipments/?$", ShipmentListView.as_view(), name="ecom-shipments"),
    re_path(
        rf"^shipments/(?P<shipment_id>{UUID_PAT})/?$",
        ShipmentDetailView.as_view(),
        name="ecom-shipment-detail",
    ),
    # Invoices
    re_path(r"^invoices/?$", InvoiceListView.as_view(), name="ecom-invoices"),
    re_path(
        rf"^invoices/(?P<invoice_id>{UUID_PAT})/?$",
        InvoiceDetailView.as_view(),
        name="ecom-invoice-detail",
    ),
    # Discounts
    re_path(r"^discounts/?$", DiscountListCreateView.as_view(), name="ecom-discounts"),
    re_path(
        rf"^discounts/(?P<discount_id>{UUID_PAT})/?$",
        DiscountDetailView.as_view(),
        name="ecom-discount-detail",
    ),
    # Reviews
    re_path(r"^reviews/?$", ReviewAdminListView.as_view(), name="ecom-reviews"),
    re_path(
        rf"^reviews/(?P<review_id>{UUID_PAT})/?$",
        ReviewAdminDetailView.as_view(),
        name="ecom-review-detail",
    ),
    # Shipping
    re_path(r"^shipping/zones/?$", ShippingMetadataView.as_view(), name="ecom-shipping-zones"),
    re_path(
        r"^shipping/methods/?$",
        ShippingMethodListCreateView.as_view(),
        name="ecom-shipping-methods",
    ),
    re_path(
        rf"^shipping/methods/(?P<method_id>{UUID_PAT})/?$",
        ShippingMethodDetailView.as_view(),
        name="ecom-shipping-method-detail",
    ),
]
