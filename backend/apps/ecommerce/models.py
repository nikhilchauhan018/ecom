"""Re-export all section models so Django discovers them under `apps.ecommerce`."""

from apps.ecommerce.sections.categories import Category, CategoryStatus
from apps.ecommerce.sections.customers import Customer, CustomerStatus
from apps.ecommerce.sections.discounts import DiscountCoupon, DiscountStatus, DiscountType
from apps.ecommerce.sections.incomplete_orders import IncompleteOrder
from apps.ecommerce.sections.invoices import Invoice, InvoiceStatus
from apps.ecommerce.sections.order_returns import OrderReturn, ReturnStatus
from apps.ecommerce.sections.orders import Order, OrderItem, OrderStatus, PaymentStatus
from apps.ecommerce.sections.product_inventory import InventorySetting, StockMovement
from apps.ecommerce.sections.products import Product, ProductStatus, ProductVariant
from apps.ecommerce.sections.reviews import ProductReview, ReviewStatus
from apps.ecommerce.sections.shipments import Shipment, ShipmentStatus
from apps.ecommerce.sections.shipping import ShippingMethod, ShippingMethodStatus, ShippingZone

__all__ = [
    "Category",
    "CategoryStatus",
    "Customer",
    "CustomerStatus",
    "DiscountCoupon",
    "DiscountStatus",
    "DiscountType",
    "IncompleteOrder",
    "InventorySetting",
    "Invoice",
    "InvoiceStatus",
    "Order",
    "OrderItem",
    "OrderReturn",
    "OrderStatus",
    "PaymentStatus",
    "Product",
    "ProductReview",
    "ProductStatus",
    "ProductVariant",
    "ReturnStatus",
    "ReviewStatus",
    "Shipment",
    "ShipmentStatus",
    "ShippingMethod",
    "ShippingMethodStatus",
    "ShippingZone",
    "StockMovement",
]
