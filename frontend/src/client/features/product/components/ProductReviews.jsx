import React, { useEffect, useMemo, useState } from 'react';
import { listProductReviews, submitProductReview } from '../../../../admin/services/api/reviews';

function StarIcons({ rating, size = 15 }) {
  const filled = Math.round(Number(rating) || 0);
  return (
    <span className="tw-inline-flex tw-items-center tw-gap-0.5" aria-label={`${filled} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg
          key={star}
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill={star <= filled ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
          className={star <= filled ? 'tw-text-amber-500' : 'tw-text-[var(--c-line)]'}
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      ))}
    </span>
  );
}

function formatReviewDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * Product Reviews & Rating submission section for ProductPage.
 * Reads and writes through the shared Admin reviews service.
 */
export function ProductReviews({ product }) {
  const [reviewsState, setReviewsState] = useState({ key: '', items: [] });
  const [formOpen, setFormOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [customerName, setCustomerName] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const productKey = `${product?.id || ''}:${product?.name || ''}`;
  const loading = reviewsState.key !== productKey;
  const reviews = useMemo(
    () => (loading ? [] : reviewsState.items),
    [loading, reviewsState.items],
  );

  useEffect(() => {
    let active = true;
    if (!product?.id && !product?.name) return undefined;
    listProductReviews({ productId: product.id, productName: product.name })
      .then((list) => {
        if (active) setReviewsState({ key: productKey, items: Array.isArray(list) ? list : [] });
      })
      .catch(() => {
        if (active) setReviewsState({ key: productKey, items: [] });
      });
    return () => { active = false; };
  }, [product?.id, product?.name, productKey]);

  const stats = useMemo(() => {
    const count = reviews.length;
    const avg = count ? reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / count : 0;
    const counts = [5, 4, 3, 2, 1].map((star) => ({
      star,
      count: reviews.filter((r) => Math.round(r.rating) === star).length,
    }));
    return { count, avg, counts };
  }, [reviews]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const created = await submitProductReview({
        productId: product.id,
        productName: product.name,
        customerName,
        rating,
        title,
        body,
      });
      setReviewsState((prev) => ({
        key: productKey,
        items: [created, ...(prev.key === productKey ? prev.items : [])],
      }));
      setCustomerName('');
      setTitle('');
      setBody('');
      setRating(5);
      setFormOpen(false);
      setSuccess('Thank you — your review has been published.');
    } catch (err) {
      setError(err?.message || 'Could not submit your review. Please check all fields.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="product-reviews-heading"
      className="tw-mx-4 lg:tw-mx-8 tw-mt-8 tw-pt-8 tw-border-t tw-border-[var(--c-line)]"
    >
      <div className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-4">
        <div>
          <h2 id="product-reviews-heading" className="tw-m-0 tw-text-xl tw-font-semibold tw-text-ink">
            Customer Reviews
          </h2>
          <p className="tw-m-0 tw-mt-1 tw-text-sm tw-text-[var(--c-muted)] tw-tabular-nums">
            {stats.count > 0
              ? `${stats.avg.toFixed(1)} out of 5 · Based on ${stats.count} ${stats.count === 1 ? 'review' : 'reviews'}`
              : 'Be the first to share your thoughts on this item.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormOpen((open) => !open);
            setError('');
            setSuccess('');
          }}
          className="tw-inline-flex tw-h-10 tw-items-center tw-justify-center tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-px-4 tw-text-sm tw-font-medium tw-text-ink hover:tw-bg-[var(--c-card)] tw-transition-colors tw-whitespace-nowrap"
        >
          {formOpen ? 'Cancel' : 'Write a review'}
        </button>
      </div>

      {success && (
        <div
          role="status"
          className="tw-mt-4 tw-rounded-xl tw-bg-[#eef9f1] tw-px-4 tw-py-3 tw-text-sm tw-text-[#176335]"
        >
          {success}
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="tw-mt-5 tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5 tw-flex tw-flex-col tw-gap-4"
        >
          <div>
            <span className="tw-block tw-text-xs tw-font-semibold tw-text-ink tw-mb-2">Your rating</span>
            <div className="tw-flex tw-items-center tw-gap-1.5" role="group" aria-label="Select rating">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  aria-pressed={rating === star}
                  aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
                  className="tw-h-9 tw-w-9 tw-inline-flex tw-items-center tw-justify-center tw-rounded-lg tw-border tw-border-[var(--c-line)] tw-bg-white"
                >
                  <svg
                    width={18}
                    height={18}
                    viewBox="0 0 24 24"
                    fill={star <= rating ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className={star <= rating ? 'tw-text-amber-500' : 'tw-text-[var(--c-muted)]'}
                  >
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                </button>
              ))}
              <span className="tw-ml-2 tw-text-xs tw-text-[var(--c-muted)] tw-tabular-nums">{rating} / 5</span>
            </div>
          </div>

          <div className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 tw-gap-3">
            <label className="tw-flex tw-flex-col tw-gap-1.5 tw-text-xs tw-font-medium tw-text-ink">
              <span>Your name</span>
              <input
                type="text"
                required
                maxLength={80}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                className="tw-h-10 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-px-3.5 tw-text-sm tw-text-ink"
              />
            </label>
            <label className="tw-flex tw-flex-col tw-gap-1.5 tw-text-xs tw-font-medium tw-text-ink">
              <span>Review headline</span>
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Summarize your experience"
                className="tw-h-10 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-px-3.5 tw-text-sm tw-text-ink"
              />
            </label>
          </div>

          <label className="tw-flex tw-flex-col tw-gap-1.5 tw-text-xs tw-font-medium tw-text-ink">
            <span>Review details</span>
            <textarea
              rows={3}
              required
              maxLength={600}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="How was the fit, fabric feel, and delivery?"
              className="tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-p-3.5 tw-text-sm tw-text-ink"
            />
          </label>

          {error && (
            <p role="alert" className="tw-m-0 tw-text-xs tw-font-medium tw-text-[var(--c-danger)]">
              {error}
            </p>
          )}

          <div>
            <button
              type="submit"
              disabled={submitting}
              className="tw-inline-flex tw-h-10 tw-items-center tw-justify-center tw-rounded-xl tw-border-0 tw-bg-[var(--brand)] tw-px-5 tw-text-sm tw-font-medium tw-text-[var(--brand-contrast)] hover:tw-opacity-90 disabled:tw-opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit review'}
            </button>
          </div>
        </form>
      )}

      <div className="tw-mt-6 tw-grid tw-grid-cols-1 lg:tw-grid-cols-[260px_minmax(0,1fr)] tw-gap-6 lg:tw-gap-10">
        {stats.count > 0 && (
          <div className="tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5 tw-self-start">
            <div className="tw-flex tw-items-baseline tw-gap-2">
              <span className="tw-text-3xl tw-font-semibold tw-text-ink tw-tabular-nums">
                {stats.avg.toFixed(1)}
              </span>
              <span className="tw-text-sm tw-text-[var(--c-muted)]">/ 5</span>
            </div>
            <div className="tw-mt-1.5">
              <StarIcons rating={stats.avg} size={16} />
            </div>
            <div className="tw-mt-4 tw-space-y-2">
              {stats.counts.map((row) => {
                const pct = stats.count ? Math.round((row.count / stats.count) * 100) : 0;
                return (
                  <div key={row.star} className="tw-flex tw-items-center tw-gap-2 tw-text-xs tw-tabular-nums">
                    <span className="tw-w-7 tw-text-[var(--c-muted)]">{row.star}★</span>
                    <div className="tw-h-2 tw-flex-1 tw-rounded-full tw-bg-white tw-overflow-hidden">
                      <div
                        className="tw-h-full tw-rounded-full tw-bg-[var(--brand)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="tw-w-6 tw-text-right tw-text-[var(--c-muted)]">{row.count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="tw-flex tw-flex-col tw-divide-y tw-divide-[var(--c-line)]">
          {loading ? (
            <p className="tw-m-0 tw-text-sm tw-text-[var(--c-muted)]">Loading reviews...</p>
          ) : reviews.length === 0 ? (
            <p className="tw-m-0 tw-text-sm tw-text-[var(--c-muted)]">
              No reviews yet for {product?.name}. Click “Write a review” to share your feedback.
            </p>
          ) : (
            reviews.map((review) => (
              <article key={review.id} className="tw-py-4 first:tw-pt-0">
                <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2">
                  <StarIcons rating={review.rating} size={14} />
                  <span className="tw-text-xs tw-text-[var(--c-muted)]">
                    {review.customer?.name || 'Customer'}
                    {review.createdAt ? ` · ${formatReviewDate(review.createdAt)}` : ''}
                  </span>
                </div>
                <h3 className="tw-m-0 tw-mt-2 tw-text-sm tw-font-semibold tw-text-ink">{review.title}</h3>
                <p className="tw-m-0 tw-mt-1 tw-text-sm tw-leading-relaxed tw-text-[var(--c-muted)]">
                  {review.body}
                </p>
              </article>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

export default ProductReviews;
