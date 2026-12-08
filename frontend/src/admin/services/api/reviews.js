import { buildQueryString, ecommerceRequest } from './ecommerceClient';

export function listReviews({ search = '', status = '', rating = '' } = {}) {
  return ecommerceRequest(`/reviews${buildQueryString({ search, status, rating })}`);
}

export function getReview(id) {
  return ecommerceRequest(`/reviews/${encodeURIComponent(id)}`, { allowNotFoundNull: true });
}

export function updateReviewStatus(id, status) {
  return ecommerceRequest(`/reviews/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { status },
  });
}

export function deleteReview(id) {
  return ecommerceRequest(`/reviews/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function listProductReviews({ productId, productName } = {}) {
  const res = await ecommerceRequest(
    `/reviews${buildQueryString({ productId, productName })}`,
    { auth: false, prefix: '/api/ecommerce' },
  );
  return res.data || [];
}

export function submitProductReview({
  productId,
  productName,
  customerName,
  customerEmail = '',
  rating,
  title,
  body,
} = {}) {
  return ecommerceRequest('/reviews', {
    method: 'POST',
    auth: false,
    prefix: '/api/ecommerce',
    body: {
      productId,
      productName,
      customerName,
      customerEmail,
      rating: Math.round(Number(rating)),
      title,
      body,
    },
  });
}
