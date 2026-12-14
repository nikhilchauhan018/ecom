import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { listPublishedFaqs, voteFaqHelpful } from '../../../admin/services/api/faqs';
import { Icon } from '../../components/ui/Icon';
import { EmptyState } from '../../components/ui/EmptyState';
import { ROUTES } from '../../config/constants';

/**
 * Customer-facing Help Center / FAQs page (/faqs).
 * Reads live published FAQs and categories from Admin FAQs and records helpfulness votes.
 */
export function FaqsPage() {
  const [faqs, setFaqs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [votedIds, setVotedIds] = useState({});

  useEffect(() => {
    let active = true;
    listPublishedFaqs()
      .then((res) => {
        if (!active) return;
        setFaqs(Array.isArray(res?.allPublished) ? res.allPublished : []);
        setCategories(
          Array.isArray(res?.categories)
            ? res.categories.filter((c) => c.status === 'published')
            : [],
        );
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setFaqs([]);
          setCategories([]);
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, []);

  const visibleFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faqs.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return `${item.question} ${item.answer} ${item.categoryName}`.toLowerCase().includes(q);
    });
  }, [faqs, selectedCategory, search]);

  const handleVote = async (id, helpful) => {
    if (votedIds[id]) return;
    setVotedIds((prev) => ({ ...prev, [id]: helpful ? 'yes' : 'no' }));
    try {
      await voteFaqHelpful(id, helpful);
    } catch {
      // Keep quiet optimistic feedback
    }
  };

  return (
    <div className="tw-w-full tw-max-w-4xl tw-mx-auto tw-px-4 lg:tw-px-8 tw-py-8 lg:tw-py-12">
      <header className="tw-pb-6 tw-border-b tw-border-[var(--c-line)]">
        <p className="tw-m-0 tw-text-xs tw-font-medium tw-text-[var(--c-muted)]">Help center</p>
        <h1 className="tw-m-0 tw-mt-1 tw-text-2xl lg:tw-text-3xl tw-font-semibold tw-tracking-tight tw-text-ink">
          Frequently Asked Questions
        </h1>
        <p className="tw-m-0 tw-mt-1.5 tw-text-sm tw-text-[var(--c-muted)]">
          Quick answers on orders, delivery timelines, sizing, payments, and returns.
        </p>

        <div className="tw-mt-5 tw-relative">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search questions (e.g., returns, shipping, COD)..."
            aria-label="Search FAQs"
            className="tw-w-full tw-h-11 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-pl-10 tw-pr-4 tw-text-sm tw-text-ink"
          />
          <span className="tw-absolute tw-left-3.5 tw-top-3.5 tw-text-[var(--c-muted)] tw-pointer-events-none">
            <Icon name="search" size={16} />
          </span>
        </div>
      </header>

      {categories.length > 0 && (
        <div className="tw-mt-5 tw-flex tw-items-center tw-gap-2 tw-overflow-x-auto tw-pb-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`tw-h-9 tw-rounded-lg tw-border-0 tw-px-3.5 tw-text-xs tw-font-medium tw-whitespace-nowrap tw-shrink-0 tw-transition-colors ${
              selectedCategory === 'all'
                ? 'tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)]'
                : 'tw-bg-[var(--c-card)] tw-text-ink hover:tw-opacity-85'
            }`}
          >
            All topics
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`tw-h-9 tw-rounded-lg tw-border-0 tw-px-3.5 tw-text-xs tw-font-medium tw-whitespace-nowrap tw-shrink-0 tw-transition-colors ${
                selectedCategory === cat.id
                  ? 'tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)]'
                  : 'tw-bg-[var(--c-card)] tw-text-ink hover:tw-opacity-85'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="tw-mt-6 tw-space-y-3">
          {Array.from({ length: 5 }, (_, idx) => (
            <div key={idx} className="tw-h-16 tw-rounded-xl tw-bg-[var(--c-card)] tw-animate-pulse" />
          ))}
        </div>
      ) : visibleFaqs.length === 0 ? (
        <div className="tw-mt-8">
          <EmptyState
            icon="info"
            title="No matching questions"
            body="Try a different keyword or reach out directly to our support team."
            actionLabel="Contact support"
            actionTo={ROUTES.CONTACT}
          />
        </div>
      ) : (
        <div className="tw-mt-6 tw-divide-y tw-divide-[var(--c-line)] tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-white">
          {visibleFaqs.map((item, idx) => (
            <details key={item.id} open={idx === 0 && !search} className="tw-group tw-p-5">
              <summary className="tw-flex tw-cursor-pointer tw-items-start tw-justify-between tw-gap-4 tw-list-none tw-text-[15px] tw-font-semibold tw-text-ink">
                <div>
                  <span className="tw-block tw-text-xs tw-font-normal tw-text-[var(--c-muted)] tw-mb-0.5">
                    {item.categoryName}
                  </span>
                  <span>{item.question}</span>
                </div>
                <Icon
                  name="chevron-right"
                  size={18}
                  className="tw-mt-1 tw-shrink-0 tw-text-[var(--c-muted)] tw-transition-transform group-open:tw-rotate-90"
                />
              </summary>
              <p className="tw-m-0 tw-mt-3 tw-whitespace-pre-line tw-text-sm tw-leading-relaxed tw-text-[var(--c-muted)]">
                {item.answer}
              </p>
              <div className="tw-mt-4 tw-flex tw-items-center tw-gap-3 tw-text-xs tw-text-[var(--c-muted)]">
                {votedIds[item.id] ? (
                  <span>Thanks for your feedback.</span>
                ) : (
                  <>
                    <span>Was this helpful?</span>
                    <button
                      type="button"
                      onClick={() => handleVote(item.id, true)}
                      className="tw-h-7 tw-rounded-lg tw-border tw-border-[var(--c-line)] tw-bg-transparent tw-px-2.5 tw-text-xs tw-text-ink hover:tw-bg-[var(--c-card)]"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVote(item.id, false)}
                      className="tw-h-7 tw-rounded-lg tw-border tw-border-[var(--c-line)] tw-bg-transparent tw-px-2.5 tw-text-xs tw-text-ink hover:tw-bg-[var(--c-card)]"
                    >
                      No
                    </button>
                  </>
                )}
              </div>
            </details>
          ))}
        </div>
      )}

      <div className="tw-mt-8 tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-6 tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-4">
        <div>
          <h2 className="tw-m-0 tw-text-base tw-font-semibold tw-text-ink">Still have a question?</h2>
          <p className="tw-m-0 tw-mt-1 tw-text-sm tw-text-[var(--c-muted)]">
            Our customer care team is happy to help with sizing, orders, or returns.
          </p>
        </div>
        <Link
          to={ROUTES.CONTACT}
          className="tw-inline-flex tw-h-10 tw-items-center tw-justify-center tw-rounded-xl tw-bg-[var(--brand)] tw-px-5 tw-text-sm tw-font-medium tw-text-[var(--brand-contrast)] tw-no-underline hover:tw-opacity-90 tw-whitespace-nowrap"
        >
          Contact us
        </Link>
      </div>
    </div>
  );
}

export default FaqsPage;
