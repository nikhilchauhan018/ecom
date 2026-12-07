import { reviewsMock } from '../../data/reviews.mock';

const STORAGE_KEY = 'ecom_storefront_reviews_v1';
const delay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 90));

const SEED_STOREFRONT_REVIEWS = [
  {
    id: 'review-sf-101',
    productId: 'prod-cotton-kurti',
    productName: 'Cotton Kurti',
    orderId: '1042',
    customer: { name: 'Ananya Verma', email: 'ananya.v@example.com' },
    rating: 5,
    title: 'Soft breathable fabric for all-day wear',
    body: 'Wore this through a full workday in warm weather and it stayed crisp and comfortable. True to size in Medium.',
    status: 'published',
    createdAt: '2026-09-18T11:20:00.000Z',
  },
  {
    id: 'review-sf-102',
    productId: 'prod-cotton-kurti',
    productName: 'Cotton Kurti',
    orderId: '1039',
    customer: { name: 'Meera Nair', email: 'meera.n@example.com' },
    rating: 4,
    title: 'Clean stitching and lovely muted colour',
    body: 'Colour looks just like the photos and stitching along the hem is neat. A gentle cold wash kept the shape intact.',
    status: 'published',
    createdAt: '2026-09-10T09:15:00.000Z',
  },
  {
    id: 'review-sf-103',
    productId: 'prod-linen-shirt',
    productName: 'Linen Shirt',
    orderId: '1038',
    customer: { name: 'Rohan Kapoor', email: 'rohan.k@example.com' },
    rating: 5,
    title: 'Tailored drape without feeling stiff',
    body: 'Lightweight linen weave that pairs easily with chinos or denim. Delivery arrived two days ahead of schedule.',
    status: 'published',
    createdAt: '2026-09-14T16:40:00.000Z',
  },
];

function readUserReviews() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUserReviews(items) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function getAllReviews() {
  const userSubmitted = readUserReviews();
  return [...userSubmitted, ...SEED_STOREFRONT_REVIEWS, ...reviewsMock];
}

export async function listReviews({ search = '', status = '', rating = '' } = {}) {
  const query = String(search).trim().toLowerCase();
  const data = getAllReviews().filter((review) => {
    const searchable = `${review.productName} ${review.customer?.name || ''} ${review.customer?.email || ''} ${review.title} ${review.body}`.toLowerCase();
    return (!query || searchable.includes(query))
      && (!status || review.status === status)
      && (!rating || review.rating === Number(rating));
  });
  return delay({ data, meta: { total: data.length } });
}

export async function getReview(id) {
  return delay(getAllReviews().find((review) => review.id === String(id)) ?? null);
}

export async function listProductReviews({ productId, productName } = {}) {
  const pid = String(productId || '').trim().toLowerCase();
  const pname = String(productName || '').trim().toLowerCase();
  const matches = getAllReviews()
    .filter((review) => {
      if (review.status !== 'published') return false;
      const rId = String(review.productId || '').trim().toLowerCase();
      const rName = String(review.productName || '').trim().toLowerCase();
      return (pid && rId === pid) || (pname && rName === pname);
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  return delay(matches);
}

export async function submitProductReview({
  productId,
  productName,
  customerName,
  customerEmail = '',
  rating,
  title,
  body,
} = {}) {
  const cleanName = String(customerName || '').trim().slice(0, 80);
  const cleanEmail = String(customerEmail || '').trim().slice(0, 120);
  const cleanTitle = String(title || '').trim().slice(0, 120);
  const cleanBody = String(body || '').trim().slice(0, 600);
  const numericRating = Math.round(Number(rating));

  if (cleanName.length < 2) throw new Error('Please enter your name (at least 2 characters).');
  if (!Number.isFinite(numericRating) || numericRating < 1 || numericRating > 5) {
    throw new Error('Please select a rating between 1 and 5 stars.');
  }
  if (cleanTitle.length < 3) throw new Error('Please add a short review headline.');
  if (cleanBody.length < 10) throw new Error('Please write at least 10 characters in your review.');

  const created = {
    id: `review-cust-${Date.now().toString(36)}`,
    productId: String(productId || '').trim() || 'product',
    productName: String(productName || '').trim() || 'Product',
    orderId: null,
    customer: {
      name: cleanName,
      email: cleanEmail || 'customer@storefront.local',
    },
    rating: numericRating,
    title: cleanTitle,
    body: cleanBody,
    status: 'published',
    createdAt: new Date().toISOString(),
  };

  const current = readUserReviews();
  writeUserReviews([created, ...current]);
  return delay(created);
}
