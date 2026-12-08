"""Ecommerce Section: Product Reviews (admin moderation & storefront submission)."""

from __future__ import annotations

from django.db import models
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.models import UUIDTimeStampedModel
from apps.common.throttling import AdminStatusThrottle
from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import (
    ProtectedEcommerceAPIView,
    create_ecommerce_notification,
    log_ecommerce_activity,
    validation_error_response,
)


class ReviewStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    PUBLISHED = "published", "Published"
    HIDDEN = "hidden", "Hidden"


class ProductReview(UUIDTimeStampedModel):
    """Customer product review with moderation lifecycle."""

    product_id_ref = models.CharField(max_length=80, db_index=True)
    product_name = models.CharField(max_length=140)
    order_id_ref = models.CharField(max_length=64, blank=True, default="")
    customer_name = models.CharField(max_length=80)
    customer_email = models.EmailField(max_length=140, blank=True, default="")
    rating = models.PositiveSmallIntegerField(default=5, db_index=True)
    title = models.CharField(max_length=120)
    body = models.TextField(max_length=1000)
    status = models.CharField(
        max_length=16,
        choices=ReviewStatus.choices,
        default=ReviewStatus.PENDING,
        db_index=True,
    )

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_reviews"
        ordering = ["-created_at"]


def serialize_review(review: ProductReview) -> dict:
    return {
        "id": str(review.id),
        "productId": review.product_id_ref,
        "productName": review.product_name,
        "orderId": review.order_id_ref or None,
        "customer": {
            "name": review.customer_name,
            "email": review.customer_email,
        },
        "rating": review.rating,
        "title": review.title,
        "body": review.body,
        "status": review.status,
        "createdAt": review.created_at.isoformat() if review.created_at else None,
    }


class ReviewModerationSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ReviewStatus.values)


class PublicReviewCreateSerializer(serializers.Serializer):
    productId = serializers.CharField(min_length=1, max_length=80, trim_whitespace=True)
    productName = serializers.CharField(min_length=1, max_length=140, trim_whitespace=True)
    customerName = serializers.CharField(min_length=2, max_length=80, trim_whitespace=True)
    customerEmail = serializers.EmailField(
        required=False, allow_blank=True, default="", max_length=140
    )
    rating = serializers.IntegerField(min_value=1, max_value=5)
    title = serializers.CharField(min_length=3, max_length=120, trim_whitespace=True)
    body = serializers.CharField(min_length=10, max_length=600, trim_whitespace=True)


class ReviewAdminListView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/reviews"""

    def get(self, request):
        search = (request.query_params.get("search") or "").strip().lower()
        status_f = (request.query_params.get("status") or "").strip()
        rating_raw = (request.query_params.get("rating") or "").strip()

        def _build():
            qs = ProductReview.objects.all()
            if status_f:
                qs = qs.filter(status=status_f)
            if rating_raw.isdigit():
                qs = qs.filter(rating=int(rating_raw))
            rows = []
            for rev in qs:
                hay = (
                    f"{rev.product_name} {rev.customer_name} {rev.customer_email} "
                    f"{rev.title} {rev.body}"
                ).lower()
                if search and search not in hay:
                    continue
                rows.append(serialize_review(rev))
            return {"data": rows, "meta": {"total": len(rows)}}

        return Response(
            cache_get_or_set(
                "reviews:admin_list",
                {"search": search, "status": status_f, "rating": rating_raw},
                _build,
            ),
            status=status.HTTP_200_OK,
        )


class ReviewAdminDetailView(ProtectedEcommerceAPIView):
    """GET/PATCH/DELETE /api/admin/ecommerce/reviews/<id>"""

    def get(self, _request, review_id):
        rev = ProductReview.objects.filter(id=review_id).first()
        if rev is None:
            return Response({"error": "Review not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(serialize_review(rev), status=status.HTTP_200_OK)

    def patch(self, request, review_id):
        rev = ProductReview.objects.filter(id=review_id).first()
        if rev is None:
            return Response({"error": "Review not found."}, status=status.HTTP_404_NOT_FOUND)
        serializer = ReviewModerationSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        rev.status = serializer.validated_data["status"]
        rev.save(update_fields=["status", "updated_at"])
        invalidate_ecommerce_cache()
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"marked review on {rev.product_name} as {rev.status}",
            category="reviews",
        )
        return Response(serialize_review(rev), status=status.HTTP_200_OK)

    def delete(self, request, review_id):
        rev = ProductReview.objects.filter(id=review_id).first()
        if rev is None:
            return Response({"deleted": False}, status=status.HTTP_200_OK)
        product_name = rev.product_name
        rev.delete()
        invalidate_ecommerce_cache()
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"deleted review on {product_name}",
            category="reviews",
        )
        return Response({"deleted": True}, status=status.HTTP_200_OK)


class PublicReviewsView(APIView):
    """GET/POST /api/ecommerce/reviews — storefront published reviews & customer submission."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [AdminStatusThrottle]

    def get(self, request):
        pid = (request.query_params.get("productId") or "").strip().lower()
        pname = (request.query_params.get("productName") or "").strip().lower()

        def _build():
            qs = ProductReview.objects.filter(status=ReviewStatus.PUBLISHED)
            matched = [
                serialize_review(rev)
                for rev in qs
                if (pid and rev.product_id_ref.lower() == pid)
                or (pname and rev.product_name.lower() == pname)
                or (not pid and not pname)
            ]
            return {"data": matched}

        return Response(
            cache_get_or_set("reviews:public", {"productId": pid, "productName": pname}, _build),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = PublicReviewCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        review = ProductReview.objects.create(
            product_id_ref=data["productId"],
            product_name=data["productName"],
            customer_name=data["customerName"],
            customer_email=data.get("customerEmail", ""),
            rating=data["rating"],
            title=data["title"],
            body=data["body"],
            status=ReviewStatus.PENDING,
        )
        create_ecommerce_notification(
            text=f"New review awaiting approval · {review.rating} stars",
            category="review",
            severity="info",
            reference_code=review.product_name[:40],
        )
        invalidate_ecommerce_cache()
        return Response(serialize_review(review), status=status.HTTP_201_CREATED)
