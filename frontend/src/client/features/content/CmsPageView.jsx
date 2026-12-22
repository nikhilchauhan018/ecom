import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AccountShell } from '../account/components/AccountShell';
import StoreSubPage from '../placeholder/StoreSubPage';
import { Icon } from '../../components/ui/Icon';
import { ROUTES } from '../../config/constants';
import { catalogProducts } from '../../data/catalog.mock';
import {
  fetchPublishedPageBySlug,
  getPublishedPageBySlug,
  resolvePageImageUrl,
  subscribePages,
} from '../../../admin/pages/services/pagesService';
import { safeAssetSrc } from '../../../admin/features/appearance/appearanceUtils';
import { useSettings } from '../../hooks/useSettings';
import { formatMoney } from '../../utils/formatMoney';
import { submitContactInquiry } from '../../../admin/services/api/contacts';
import { subscribeStorefrontNewsletter } from '../../../admin/services/api/newsletters';

const SAFE_MAILTO_EMAIL = /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]{2,}$/;

const SIZE_CHART_CM = [
  { size: 'XS', chest: '84–88', waist: '66–70', length: '66' },
  { size: 'S', chest: '89–94', waist: '71–76', length: '68' },
  { size: 'M', chest: '95–100', waist: '77–82', length: '70' },
  { size: 'L', chest: '101–107', waist: '83–89', length: '72' },
  { size: 'XL', chest: '108–114', waist: '90–96', length: '74' },
];

const SIZE_CHART_INCH = [
  { size: 'XS', chest: '33–35', waist: '26–28', length: '26' },
  { size: 'S', chest: '35–37', waist: '28–30', length: '27' },
  { size: 'M', chest: '37–39', waist: '30–32', length: '27.5' },
  { size: 'L', chest: '40–42', waist: '33–35', length: '28.5' },
  { size: 'XL', chest: '42–45', waist: '35–38', length: '29' },
];

function ContactFormBlock({ successMessage }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    if (!name.trim() || !email.trim() || !message.trim()) {
      setError('Please complete your name, email, and message.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await submitContactInquiry({
        name,
        email,
        topic: 'general',
        subject: `Page inquiry from ${name.trim()}`,
        message,
      });
      setConfirmation(result);
      setName('');
      setEmail('');
      setMessage('');
    } catch (err) {
      setError(err?.message || 'Unable to send your message right now.');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <div
        role="status"
        className="tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5 tw-text-sm tw-text-ink"
      >
        {successMessage || confirmation.autoReply || 'Thank you! Your message has been received.'}
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="tw-flex tw-flex-col tw-gap-3 tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5"
    >
      <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
        <input
          type="text"
          required
          maxLength={100}
          placeholder="Your name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError('');
          }}
          className="tw-h-11 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-px-3.5 tw-text-sm tw-text-ink"
        />
        <input
          type="email"
          required
          maxLength={140}
          placeholder="Your email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError('');
          }}
          className="tw-h-11 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-px-3.5 tw-text-sm tw-text-ink"
        />
      </div>
      <textarea
        rows={4}
        required
        maxLength={2000}
        placeholder="How can we help?"
        value={message}
        onChange={(e) => {
          setMessage(e.target.value);
          if (error) setError('');
        }}
        className="tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-p-3.5 tw-text-sm tw-text-ink"
      />
      {error && (
        <p role="alert" className="tw-m-0 tw-text-xs tw-font-medium tw-text-[var(--c-danger)]">
          {error}
        </p>
      )}
      <div>
        <button
          type="submit"
          disabled={submitting}
          className="tw-inline-flex tw-h-10 tw-items-center tw-justify-center tw-rounded-xl tw-border-0 tw-bg-[var(--c-brand)] tw-px-5 tw-text-sm tw-font-medium tw-text-white disabled:tw-opacity-50"
        >
          {submitting ? 'Sending…' : 'Send message'}
        </button>
      </div>
    </form>
  );
}

function NewsletterBlock({ heading }) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || !email.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await subscribeStorefrontNewsletter({ email, source: 'footer_form' });
      const codeNote = res.welcomeDiscountCode ? ` Use code ${res.welcomeDiscountCode} at checkout.` : '';
      setConfirmation(
        res.pendingConfirmation
          ? `Thanks for signing up! Please check your inbox to confirm your subscription.${codeNote}`
          : res.alreadySubscribed
            ? `You're already subscribed!${codeNote}`
            : `Thanks for subscribing!${codeNote}`,
      );
      setEmail('');
    } catch (err) {
      setError(err?.message || 'Unable to subscribe right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5">
      <h2 className="tw-m-0 tw-mb-3 tw-text-base tw-font-semibold tw-text-ink">{heading}</h2>
      {confirmation ? (
        <p role="status" className="tw-m-0 tw-text-sm tw-text-[var(--c-muted)]">
          {confirmation}
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="tw-flex tw-flex-col tw-gap-2.5" noValidate>
          <div className="tw-flex tw-flex-wrap tw-gap-2.5">
            <input
              type="email"
              required
              placeholder="Enter your email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError('');
              }}
              className="tw-h-10 tw-min-w-[200px] tw-flex-1 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-px-3.5 tw-text-sm tw-text-ink"
            />
            <button
              type="submit"
              disabled={submitting}
              className="tw-inline-flex tw-h-10 tw-items-center tw-justify-center tw-rounded-xl tw-border-0 tw-bg-[var(--c-brand)] tw-px-4 tw-text-sm tw-font-medium tw-text-white disabled:tw-opacity-50"
            >
              {submitting ? 'Joining…' : 'Subscribe'}
            </button>
          </div>
          {error && (
            <p role="alert" className="tw-m-0 tw-text-xs tw-font-medium tw-text-[var(--c-danger)]">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

function PageBlock({ block, settings }) {
  switch (block.type) {
    case 'heading':
      return block.level === 3 ? (
        <h3 className="tw-m-0 tw-text-base tw-font-semibold tw-text-ink">{block.text}</h3>
      ) : (
        <h2 className="tw-m-0 tw-text-lg tw-font-semibold tw-text-ink">{block.text}</h2>
      );

    case 'text':
      return (
        <div className="tw-space-y-2.5">
          {String(block.text || '').split(/\n{2,}/).map((para, idx) => (
            <p key={idx} className="tw-m-0 tw-whitespace-pre-line tw-text-sm tw-leading-relaxed tw-text-ink">
              {para}
            </p>
          ))}
        </div>
      );

    case 'map':
      return (
        <div className="tw-flex tw-items-start tw-gap-3 tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-4">
          <span className="tw-mt-0.5 tw-flex tw-h-9 tw-w-9 tw-shrink-0 tw-items-center tw-justify-center tw-rounded-xl tw-bg-white tw-text-ink">
            <Icon name="map-pin" size={18} />
          </span>
          <div>
            <div className="tw-text-sm tw-font-medium tw-text-ink">Store location</div>
            <p className="tw-m-0 tw-mt-1 tw-text-sm tw-text-[var(--c-muted)]">{block.address}</p>
          </div>
        </div>
      );

    case 'contactInfo': {
      const safeEmail = typeof block.email === 'string' && SAFE_MAILTO_EMAIL.test(block.email.trim())
        ? block.email.trim()
        : '';
      const safeTel = typeof block.phone === 'string' ? block.phone.replace(/[^\d+]/g, '') : '';
      return (
        <div className="tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5">
          <h2 className="tw-m-0 tw-mb-3 tw-text-base tw-font-semibold tw-text-ink">{block.title}</h2>
          <div className="tw-flex tw-flex-wrap tw-gap-4 tw-text-sm">
            {safeTel && (
              <a href={`tel:${safeTel}`} className="tw-text-ink tw-no-underline">
                Phone: {block.phone}
              </a>
            )}
            {safeEmail && (
              <a href={`mailto:${safeEmail}`} className="tw-text-ink tw-no-underline">
                Email: {safeEmail}
              </a>
            )}
            {!safeTel && !safeEmail && (
              <span className="tw-text-[var(--c-muted)]">Contact details available via the form below.</span>
            )}
          </div>
        </div>
      );
    }

    case 'contactForm':
      return <ContactFormBlock successMessage={block.successMessage} />;

    case 'sizeGuide': {
      const rows = block.unit === 'inch' ? SIZE_CHART_INCH : SIZE_CHART_CM;
      const unitLabel = block.unit === 'inch' ? 'in' : 'cm';
      return (
        <div className="tw-space-y-3">
          <h2 className="tw-m-0 tw-text-base tw-font-semibold tw-text-ink">
            {block.title} ({unitLabel})
          </h2>
          <div className="tw-overflow-x-auto tw-rounded-xl tw-border tw-border-[var(--c-line)]">
            <table className="tw-w-full tw-border-collapse tw-text-left tw-text-sm">
              <thead className="tw-bg-[var(--c-card)]">
                <tr>
                  <th className="tw-px-4 tw-py-2.5 tw-font-medium">Size</th>
                  <th className="tw-px-4 tw-py-2.5 tw-font-medium">Chest ({unitLabel})</th>
                  <th className="tw-px-4 tw-py-2.5 tw-font-medium">Waist ({unitLabel})</th>
                  <th className="tw-px-4 tw-py-2.5 tw-font-medium">Length ({unitLabel})</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.size} className="tw-border-t tw-border-[var(--c-line)]">
                    <td className="tw-px-4 tw-py-2.5 tw-font-medium">{row.size}</td>
                    <td className="tw-px-4 tw-py-2.5">{row.chest}</td>
                    <td className="tw-px-4 tw-py-2.5">{row.waist}</td>
                    <td className="tw-px-4 tw-py-2.5">{row.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    case 'productCollection': {
      const slug = String(block.collectionSlug || '').toLowerCase();
      const matched = catalogProducts.filter(
        (p) => p.category === slug || p.gender === slug || p.fabric === slug,
      );
      const items = (matched.length ? matched : catalogProducts).slice(0, block.limit || 4);
      return (
        <div className="tw-grid tw-grid-cols-2 tw-gap-3 sm:tw-grid-cols-4">
          {items.map((item) => (
            <Link
              key={item.id}
              to={`/product/${item.slug}`}
              className="tw-flex tw-flex-col tw-gap-2 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-p-3 tw-text-ink tw-no-underline"
            >
              <div
                className="tw-aspect-[4/5] tw-w-full tw-rounded-lg"
                style={{ backgroundColor: item.colorHex || '#f2f2ef' }}
              />
              <div className="tw-truncate tw-text-sm tw-font-medium">{item.name}</div>
              <div className="tw-text-sm tw-text-[var(--c-muted)]">
                {formatMoney(Number(item.price) || 0, settings)}
              </div>
            </Link>
          ))}
        </div>
      );
    }

    case 'newsletter':
      return <NewsletterBlock heading={block.heading} />;

    default:
      return null;
  }
}

export function CmsPageView() {
  const { slug = '' } = useParams();
  const settings = useSettings();
  const [fetched, setFetched] = useState(() => {
    const cached = getPublishedPageBySlug(slug);
    return { slug, page: cached, ready: Boolean(cached) };
  });

  useEffect(() => {
    let active = true;
    fetchPublishedPageBySlug(slug)
      .then((nextPage) => {
        if (!active) return;
        setFetched({ slug, page: nextPage, ready: true });
      })
      .catch(() => {
        if (!active) return;
        setFetched((prev) => (prev.slug === slug ? { ...prev, ready: true } : { slug, page: null, ready: true }));
      });

    const unsub = subscribePages(() => {
      const next = getPublishedPageBySlug(slug);
      if (next) setFetched({ slug, page: next, ready: true });
    });

    return () => {
      active = false;
      unsub();
    };
  }, [slug]);

  const cachedForSlug = fetched.slug === slug ? fetched.page : getPublishedPageBySlug(slug);
  const page = cachedForSlug;
  const loading = fetched.slug === slug ? !fetched.ready && !page : !page;

  useEffect(() => {
    if (!page) return undefined;
    const prevTitle = document.title;
    document.title = page.seoTitle || page.name;
    return () => {
      document.title = prevTitle;
    };
  }, [page]);

  if (loading) {
    return (
      <AccountShell title="Loading…" fallbackTo={ROUTES.HOME} desktopBackTo={null}>
        <p className="tw-m-0 tw-text-sm tw-text-[var(--c-muted)]">Loading page…</p>
      </AccountShell>
    );
  }

  if (!page) {
    return <StoreSubPage title="Page Not Found" />;
  }

  const heroSrc = safeAssetSrc(resolvePageImageUrl(page.imageUrl));

  return (
    <AccountShell title={page.name} fallbackTo={ROUTES.HOME} desktopBackTo={null}>
      {heroSrc && (
        <div className="tw-overflow-hidden tw-rounded-2xl tw-border tw-border-[var(--c-line)]">
          <img
            src={heroSrc}
            alt={page.name}
            className="tw-max-h-72 tw-w-full tw-object-cover"
          />
        </div>
      )}

      {page.description && (
        <p className="tw-m-0 tw-text-[15px] tw-leading-relaxed tw-text-[var(--c-muted)]">
          {page.description}
        </p>
      )}

      {page.blocks?.length > 0 ? (
        <div className="tw-flex tw-flex-col tw-gap-5">
          {page.blocks.map((block) => (
            <PageBlock key={block.id} block={block} settings={settings} />
          ))}
        </div>
      ) : (
        !page.description && (
          <p className="tw-m-0 tw-text-sm tw-text-[var(--c-muted)]">
            This page is published. Add content blocks from Admin → Pages to populate it.
          </p>
        )
      )}

      {page.faqs?.length > 0 && (
        <section className="tw-space-y-3 tw-border-t tw-border-[var(--c-line)] tw-pt-5">
          <h2 className="tw-m-0 tw-text-base tw-font-semibold tw-text-ink">
            Frequently asked questions
          </h2>
          <div className="tw-space-y-2.5">
            {page.faqs.map((faq) => (
              <details
                key={faq.id}
                className="tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-4"
              >
                <summary className="tw-cursor-pointer tw-text-sm tw-font-medium tw-text-ink">
                  {faq.question}
                </summary>
                <p className="tw-m-0 tw-mt-2 tw-text-sm tw-leading-relaxed tw-text-[var(--c-muted)]">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>
      )}
    </AccountShell>
  );
}

export default CmsPageView;
