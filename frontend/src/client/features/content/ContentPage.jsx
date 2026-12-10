import React, { useEffect, useState } from 'react';
import { AccountShell } from '../account/components/AccountShell';
import { Icon } from '../../components/ui/Icon';
import { CONTENT_PAGES } from '../../data/content';
import { useSettings } from '../../hooks/useSettings';
import { ROUTES } from '../../config/constants';
import { buildWhatsAppUrl } from '../../utils/account';
import {
  getPublicContactSettings,
  submitContactInquiry,
} from '../../../admin/services/api/contacts';

const SAFE_MAILTO_EMAIL = /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]{2,}$/;

const INITIAL_CONTACT_FORM = {
  name: '',
  email: '',
  phone: '',
  topic: 'order_issue',
  orderNumber: '',
  subject: '',
  message: '',
};

function ContactCards({ settings, contactSettings }) {
  const phone = contactSettings?.phone || settings.supportPhone || '';
  const whatsappNumber = contactSettings?.whatsapp || phone;
  const rawEmail = String(contactSettings?.supportEmail || '').trim();
  const safeEmail = SAFE_MAILTO_EMAIL.test(rawEmail) ? rawEmail : '';
  const telHref = phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : null;
  const whatsappHref = buildWhatsAppUrl(whatsappNumber);

  const cards = [
    telHref && { id: 'call', icon: 'phone', label: phone, href: telHref, external: false },
    whatsappHref && { id: 'wa', icon: 'message-circle', label: 'WhatsApp', href: whatsappHref, external: true },
    safeEmail && { id: 'email', icon: 'mail', label: safeEmail, href: `mailto:${safeEmail}`, external: false },
  ].filter(Boolean);

  const hasMeta = Boolean(contactSettings?.businessHours || contactSettings?.address);

  if (cards.length === 0 && !hasMeta) return null;

  return (
    <div className="tw-space-y-3">
      {cards.length > 0 && (
        <ul className="tw-m-0 tw-grid tw-list-none tw-gap-3 tw-p-0 sm:tw-grid-cols-2">
          {cards.map((card) => (
            <li key={card.id}>
              <a
                href={card.href}
                {...(card.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="tw-flex tw-items-center tw-gap-3 tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-p-4 tw-text-ink hover:tw-bg-[var(--c-card)] tw-no-underline"
              >
                <span className="tw-flex tw-h-9 tw-w-9 tw-shrink-0 tw-items-center tw-justify-center tw-rounded-xl tw-bg-[var(--c-success-tint)] tw-text-[var(--c-success)]">
                  <Icon name={card.icon} size={18} />
                </span>
                <span className="tw-truncate tw-text-[15px] tw-font-medium">{card.label}</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {hasMeta && (
        <div className="tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-4 tw-text-xs tw-text-[var(--c-muted)] tw-space-y-1">
          {contactSettings.businessHours && (
            <p className="tw-m-0">
              <strong className="tw-text-[var(--c-ink)]">Support hours:</strong> {contactSettings.businessHours}
              {contactSettings.responseSla ? ` · Typical reply: ${contactSettings.responseSla}` : ''}
            </p>
          )}
          {contactSettings.address && (
            <p className="tw-m-0">
              <strong className="tw-text-[var(--c-ink)]">Store &amp; return address:</strong> {contactSettings.address}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ContactInquiryForm() {
  const [form, setForm] = useState(INITIAL_CONTACT_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (error) setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const result = await submitContactInquiry(form);
      setConfirmation(result);
      setForm(INITIAL_CONTACT_FORM);
    } catch (err) {
      setError(err?.message || 'Unable to send your message right now.');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <section
        aria-live="polite"
        className="tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5 sm:tw-p-6"
      >
        <p className="tw-m-0 tw-text-xs tw-font-semibold tw-uppercase tw-tracking-[0.12em] tw-text-[#176335]">
          Message Sent{confirmation.contact?.id ? ` · ${confirmation.contact.id}` : ''}
        </p>
        <h2 className="tw-mt-1 tw-mb-2 tw-text-lg tw-font-semibold tw-text-[var(--c-ink)]">
          Thanks for reaching out
        </h2>
        <p className="tw-m-0 tw-text-sm tw-text-[var(--c-muted)] tw-leading-relaxed">
          {confirmation.autoReply || 'Our support team has received your inquiry and will reply shortly.'}
        </p>
        {confirmation.responseSla && (
          <p className="tw-m-0 tw-mt-2 tw-text-xs tw-text-[var(--c-muted)]">
            Typical response time: {confirmation.responseSla}
          </p>
        )}
        <button
          type="button"
          onClick={() => setConfirmation(null)}
          className="tw-mt-4 tw-px-4 tw-py-2 tw-rounded-full tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-text-xs tw-font-semibold tw-text-[var(--c-ink)]"
        >
          Send another message
        </button>
      </section>
    );
  }

  return (
    <section className="tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5 sm:tw-p-6">
      <h2 className="tw-m-0 tw-mb-1 tw-text-base tw-font-semibold tw-text-[var(--c-ink)]">
        Send us a message
      </h2>
      <p className="tw-m-0 tw-mb-4 tw-text-xs tw-text-[var(--c-muted)]">
        Have a question about sizing, shipping, or an existing order? Write to us below.
      </p>

      <form onSubmit={handleSubmit} className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 tw-gap-3.5" noValidate>
        <label className="tw-flex tw-flex-col tw-gap-1">
          <span className="tw-text-xs tw-font-medium tw-text-[var(--c-ink)]">Your name *</span>
          <input
            type="text"
            required
            maxLength={100}
            value={form.name}
            onChange={(e) => updateField('name', e.target.value)}
            placeholder="e.g. Ananya Verma"
            className="tw-h-11 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-px-3 tw-text-sm tw-text-[var(--c-ink)]"
          />
        </label>

        <label className="tw-flex tw-flex-col tw-gap-1">
          <span className="tw-text-xs tw-font-medium tw-text-[var(--c-ink)]">Email address *</span>
          <input
            type="email"
            required
            maxLength={140}
            value={form.email}
            onChange={(e) => updateField('email', e.target.value)}
            placeholder="you@example.com"
            className="tw-h-11 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-px-3 tw-text-sm tw-text-[var(--c-ink)]"
          />
        </label>

        <label className="tw-flex tw-flex-col tw-gap-1">
          <span className="tw-text-xs tw-font-medium tw-text-[var(--c-ink)]">Phone (optional)</span>
          <input
            type="tel"
            maxLength={32}
            value={form.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            placeholder="+91 98765 43210"
            className="tw-h-11 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-px-3 tw-text-sm tw-text-[var(--c-ink)]"
          />
        </label>

        <label className="tw-flex tw-flex-col tw-gap-1">
          <span className="tw-text-xs tw-font-medium tw-text-[var(--c-ink)]">Topic</span>
          <select
            value={form.topic}
            onChange={(e) => updateField('topic', e.target.value)}
            className="tw-h-11 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-px-3 tw-text-sm tw-text-[var(--c-ink)]"
          >
            <option value="order_issue">Order &amp; Delivery</option>
            <option value="return_refund">Return &amp; Refund</option>
            <option value="product_query">Product &amp; Sizing</option>
            <option value="payment_billing">Payment &amp; Billing</option>
            <option value="bulk_wholesale">Bulk / Wholesale</option>
            <option value="general">General Inquiry</option>
          </select>
        </label>

        <label className="tw-flex tw-flex-col tw-gap-1 sm:tw-col-span-2">
          <span className="tw-text-xs tw-font-medium tw-text-[var(--c-ink)]">Order ID (optional)</span>
          <input
            type="text"
            maxLength={40}
            value={form.orderNumber}
            onChange={(e) => updateField('orderNumber', e.target.value)}
            placeholder="e.g. #1042"
            className="tw-h-11 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-px-3 tw-text-sm tw-text-[var(--c-ink)]"
          />
        </label>

        <label className="tw-flex tw-flex-col tw-gap-1 sm:tw-col-span-2">
          <span className="tw-text-xs tw-font-medium tw-text-[var(--c-ink)]">Subject *</span>
          <input
            type="text"
            required
            maxLength={160}
            value={form.subject}
            onChange={(e) => updateField('subject', e.target.value)}
            placeholder="How can we help?"
            className="tw-h-11 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-px-3 tw-text-sm tw-text-[var(--c-ink)]"
          />
        </label>

        <label className="tw-flex tw-flex-col tw-gap-1 sm:tw-col-span-2">
          <span className="tw-text-xs tw-font-medium tw-text-[var(--c-ink)]">Message *</span>
          <textarea
            rows={4}
            required
            maxLength={2000}
            value={form.message}
            onChange={(e) => updateField('message', e.target.value)}
            placeholder="Share details so we can help quickly..."
            className="tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-p-3 tw-text-sm tw-text-[var(--c-ink)]"
          />
        </label>

        {error && (
          <p role="alert" className="tw-m-0 sm:tw-col-span-2 tw-text-xs tw-font-medium tw-text-[var(--c-danger)]">
            {error}
          </p>
        )}

        <div className="sm:tw-col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="tw-px-6 tw-py-2.5 tw-rounded-full tw-border-0 tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)] tw-text-sm tw-font-medium hover:tw-opacity-90 disabled:tw-opacity-50"
          >
            {submitting ? 'Sending…' : 'Send message'}
          </button>
        </div>
      </form>
    </section>
  );
}

/**
 * Renders one of the static pages from data/content.js (About, Contact, policies).
 * Public: no sign-in needed. Content is plain text rendered through React (no HTML injection).
 * @param {{ pageId: keyof typeof CONTENT_PAGES }} props
 */
export function ContentPage({ pageId }) {
  const settings = useSettings();
  const [contactSettings, setContactSettings] = useState(null);
  const page = CONTENT_PAGES[pageId];
  const fill = (text) => text.replaceAll('{store}', settings.storeName);

  useEffect(() => {
    if (pageId !== 'contact') return undefined;
    let active = true;
    getPublicContactSettings()
      .then((data) => {
        if (active && data) setContactSettings(data);
      })
      .catch(() => {
        // Fallback to store defaults if contact settings are not configured yet
      });
    return () => { active = false; };
  }, [pageId]);

  if (!page) return null;

  return (
    <AccountShell title={page.title} fallbackTo={ROUTES.HOME} desktopBackTo={null}>
      <p className="tw-m-0 tw-text-[15px] tw-leading-relaxed tw-text-[var(--c-muted)]">{fill(page.intro)}</p>

      {pageId === 'contact' && (
        <>
          <ContactCards settings={settings} contactSettings={contactSettings} />
          <ContactInquiryForm />
        </>
      )}

      {page.sections.map((section) => (
        <section key={section.heading}>
          <h2 className="tw-m-0 tw-mb-2 tw-text-base tw-font-semibold tw-text-ink">{section.heading}</h2>
          {section.paragraphs?.map((paragraph) => (
            <p key={paragraph} className="tw-m-0 tw-mb-2 tw-text-sm tw-leading-relaxed tw-text-ink">
              {fill(paragraph)}
            </p>
          ))}
          {section.list && (
            <ul className="tw-m-0 tw-flex tw-list-none tw-flex-col tw-gap-2 tw-p-0 tw-text-sm tw-text-ink">
              {section.list.map((item) => (
                <li key={item} className="tw-flex tw-items-start tw-gap-2.5">
                  <Icon name="check" size={16} className="tw-mt-0.5 tw-shrink-0 tw-text-[var(--c-success)]" />
                  {fill(item)}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </AccountShell>
  );
}

export default ContentPage;
