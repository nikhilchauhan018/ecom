import { useState } from 'react';
import Icon from '../../../components/ui/Icon';

export default function FaqStorefrontPreview({
  faqs = [],
  categories = [],
  singleMode = false,
}) {
  const [openId, setOpenId] = useState(faqs[0]?.id || 'preview-single');
  const [activeCatId, setActiveCatId] = useState('all');

  if (singleMode) {
    const item = faqs[0];
    const isOpen = openId === (item?.id || 'preview-single');
    const paragraphs = String(item?.answer || '')
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    return (
      <div className="tw-rounded-lg tw-border tw-border-solid tw-border-line tw-bg-page tw-p-4">
        <div className="tw-mb-3 tw-flex tw-items-center tw-justify-between tw-gap-2 tw-text-xs tw-text-muted">
          <span>{item?.categoryName || 'Selected category'}</span>
          <span>{item?.featured ? 'Featured on Help Center' : 'Standard accordion item'}</span>
        </div>

        <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-card">
          <button
            type="button"
            onClick={() => setOpenId(isOpen ? '' : item?.id || 'preview-single')}
            aria-expanded={isOpen}
            className="tw-flex tw-w-full tw-items-center tw-justify-between tw-gap-3 tw-border-0 tw-bg-transparent tw-px-4 tw-py-3.5 tw-text-left tw-text-sm tw-font-semibold tw-text-ink"
          >
            <span>{item?.question?.trim() || 'Your customer question will appear here…'}</span>
            <Icon
              name="chevron"
              size={16}
              className={`tw-shrink-0 tw-text-muted tw-transition-transform ${isOpen ? 'tw-rotate-180' : ''}`}
            />
          </button>

          {isOpen && (
            <div className="tw-border-t tw-border-solid tw-border-hair tw-px-4 tw-py-3.5 tw-text-sm tw-leading-relaxed tw-text-muted">
              {paragraphs.length > 0 ? (
                <div className="tw-flex tw-flex-col tw-gap-2.5">
                  {paragraphs.map((para, idx) => (
                    <p key={idx} className="tw-m-0 tw-whitespace-pre-line">
                      {para}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="tw-m-0 tw-italic">Write a clear answer to preview customer readability.</p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const publishedCategories = categories.filter((c) => c.status === 'published');
  const visibleFaqs =
    activeCatId === 'all' ? faqs : faqs.filter((f) => f.categoryId === activeCatId);

  return (
    <div className="tw-flex tw-flex-col tw-gap-4">
      <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
        <button
          type="button"
          onClick={() => setActiveCatId('all')}
          className={`tw-rounded-md tw-border tw-border-solid tw-px-3 tw-py-1.5 tw-text-xs tw-font-medium tw-transition-colors ${
            activeCatId === 'all'
              ? 'tw-border-[var(--c-brand)] tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)]'
              : 'tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page'
          }`}
        >
          All ({faqs.length})
        </button>
        {publishedCategories.map((cat) => {
          const count = faqs.filter((f) => f.categoryId === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCatId(cat.id)}
              className={`tw-rounded-md tw-border tw-border-solid tw-px-3 tw-py-1.5 tw-text-xs tw-font-medium tw-transition-colors ${
                activeCatId === cat.id
                  ? 'tw-border-[var(--c-brand)] tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)]'
                  : 'tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page'
              }`}
            >
              {cat.name} ({count})
            </button>
          );
        })}
      </div>

      {visibleFaqs.length === 0 ? (
        <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-6 tw-text-center tw-text-sm tw-text-muted">
          No published FAQs in this category yet.
        </div>
      ) : (
        <div className="tw-flex tw-flex-col tw-divide-y tw-divide-[var(--c-hair)] tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-card">
          {visibleFaqs.map((faq) => {
            const isOpen = openId === faq.id;
            return (
              <div key={faq.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? '' : faq.id)}
                  aria-expanded={isOpen}
                  className="tw-flex tw-w-full tw-items-center tw-justify-between tw-gap-3 tw-border-0 tw-bg-transparent tw-px-4 tw-py-3.5 tw-text-left"
                >
                  <span className="tw-min-w-0">
                    <span className="tw-block tw-text-sm tw-font-medium tw-text-ink">
                      {faq.question}
                    </span>
                    <span className="tw-mt-0.5 tw-block tw-text-xs tw-text-muted">
                      {faq.categoryName}
                    </span>
                  </span>
                  <Icon
                    name="chevron"
                    size={16}
                    className={`tw-shrink-0 tw-text-muted tw-transition-transform ${isOpen ? 'tw-rotate-180' : ''}`}
                  />
                </button>
                {isOpen && (
                  <div className="tw-px-4 tw-pb-4 tw-text-sm tw-leading-relaxed tw-text-muted tw-whitespace-pre-line">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
