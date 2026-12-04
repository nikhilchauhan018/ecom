import { useState } from 'react';

export default function EmailCampaignPreview({ campaign, settings }) {
  const [viewport, setViewport] = useState('desktop');

  const senderName = settings?.senderName || 'Atelier Store';
  const replyTo = settings?.replyToEmail || 'hello@atelierstore.in';
  const footerAddress = settings?.footerAddress || 'Atelier Retail Pvt. Ltd.';
  const subject = campaign?.subject?.trim() || 'Your email subject line will appear here';
  const previewText =
    campaign?.previewText?.trim() || 'Optional inbox preview text appears next to the subject line…';
  const bodyParagraphs = String(campaign?.body || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="tw-flex tw-flex-col tw-gap-3">
      <div className="tw-flex tw-items-center tw-justify-between tw-gap-2">
        <span className="tw-text-xs tw-font-medium tw-text-muted">Inbox row preview</span>
        <div className="tw-inline-flex tw-rounded-md tw-border tw-border-solid tw-border-field tw-p-0.5">
          {['desktop', 'mobile'].map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewport(mode)}
              className={`tw-rounded tw-border-0 tw-px-2.5 tw-py-1 tw-text-xs tw-font-medium tw-capitalize ${
                viewport === mode
                  ? 'tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)]'
                  : 'tw-bg-transparent tw-text-muted hover:tw-text-ink'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-px-3.5 tw-py-2.5">
        <div className="tw-flex tw-items-center tw-justify-between tw-gap-2">
          <span className="tw-text-xs tw-font-semibold tw-text-ink">{senderName}</span>
          <span className="tw-text-[11px] tw-text-muted">Just now</span>
        </div>
        <div className="tw-mt-0.5 tw-truncate tw-text-xs tw-font-medium tw-text-ink">{subject}</div>
        <div className="tw-truncate tw-text-xs tw-text-muted">{previewText}</div>
      </div>

      <div className="tw-flex tw-justify-center tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-4">
        <div
          className={`tw-w-full tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-card tw-transition-all ${
            viewport === 'mobile' ? 'tw-max-w-[320px]' : 'tw-max-w-full'
          }`}
        >
          <div className="tw-border-b tw-border-solid tw-border-hair tw-px-5 tw-py-4">
            <div className="tw-text-sm tw-font-semibold tw-tracking-tight tw-text-ink">
              {senderName}
            </div>
            <div className="tw-mt-0.5 tw-text-xs tw-text-muted">{replyTo}</div>
          </div>

          <div className="tw-px-5 tw-py-5">
            <h3 className="tw-m-0 tw-text-base tw-font-semibold tw-leading-snug tw-text-ink">
              {subject}
            </h3>

            <div className="tw-mt-3 tw-flex tw-flex-col tw-gap-2.5 tw-text-sm tw-leading-relaxed tw-text-muted">
              {bodyParagraphs.length > 0 ? (
                bodyParagraphs.map((para, idx) => (
                  <p key={idx} className="tw-m-0 tw-whitespace-pre-line">
                    {para}
                  </p>
                ))
              ) : (
                <p className="tw-m-0 tw-italic">
                  Write your announcement or seasonal offer to preview the rendered message.
                </p>
              )}
            </div>

            {campaign?.couponCode?.trim() && (
              <div className="tw-mt-4 tw-rounded-md tw-border tw-border-dashed tw-border-field tw-bg-page tw-px-4 tw-py-3 tw-text-center">
                <div className="tw-text-xs tw-text-muted">Use code at checkout</div>
                <div className="tw-mt-1 tw-font-mono tw-text-base tw-font-semibold tw-tracking-wider tw-text-ink">
                  {campaign.couponCode.trim().toUpperCase()}
                </div>
              </div>
            )}

            {campaign?.ctaLabel?.trim() && (
              <div className="tw-mt-5">
                <span className="tw-inline-block tw-rounded-md tw-bg-[var(--c-brand)] tw-px-5 tw-py-2.5 tw-text-xs tw-font-medium tw-text-[var(--c-brand-contrast)]">
                  {campaign.ctaLabel.trim()}
                </span>
              </div>
            )}
          </div>

          <div className="tw-border-t tw-border-solid tw-border-hair tw-px-5 tw-py-3 tw-text-[11px] tw-text-muted">
            <div>{footerAddress}</div>
            <div className="tw-mt-1">
              You received this email because you subscribed at {senderName}.{' '}
              <span className="tw-underline">Unsubscribe</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
