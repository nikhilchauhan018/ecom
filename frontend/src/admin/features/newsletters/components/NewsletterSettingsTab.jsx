import { useState } from 'react';
import Button from '../../../components/ui/Button';
import Icon from '../../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../../components/ui/AsyncState';
import { useResource } from '../../../hooks/useResource';
import {
  getNewsletterSettings,
  updateNewsletterSettings,
} from '../../../services/api/newsletters';
import { validateNewsletterSettings } from '../newsletterUtils';

function SettingsForm({ initial, onSaved }) {
  const [senderName, setSenderName] = useState(initial.senderName ?? '');
  const [replyToEmail, setReplyToEmail] = useState(initial.replyToEmail ?? '');
  const [signupHeading, setSignupHeading] = useState(initial.signupHeading ?? '');
  const [signupSubtitle, setSignupSubtitle] = useState(initial.signupSubtitle ?? '');
  const [welcomeDiscountCode, setWelcomeDiscountCode] = useState(initial.welcomeDiscountCode ?? '');
  const [doubleOptIn, setDoubleOptIn] = useState(Boolean(initial.doubleOptIn));
  const [sendWelcomeEmail, setSendWelcomeEmail] = useState(Boolean(initial.sendWelcomeEmail));
  const [checkoutOptInDefault, setCheckoutOptInDefault] = useState(
    Boolean(initial.checkoutOptInDefault),
  );
  const [footerAddress, setFooterAddress] = useState(initial.footerAddress ?? '');

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setNotice(null);
    const payload = {
      senderName,
      replyToEmail,
      signupHeading,
      signupSubtitle,
      welcomeDiscountCode,
      doubleOptIn,
      sendWelcomeEmail,
      checkoutOptInDefault,
      footerAddress,
    };
    const nextErrors = validateNewsletterSettings(payload);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      await updateNewsletterSettings(payload);
      setNotice({ tone: 'success', text: 'Newsletter settings saved.' });
      onSaved?.();
    } catch (saveError) {
      setNotice({ tone: 'error', text: saveError.message || 'Unable to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="tw-grid tw-grid-cols-1 tw-gap-6 lg:tw-grid-cols-12">
      <div className="tw-flex tw-flex-col tw-gap-5 lg:tw-col-span-7">
        {notice && (
          <div
            role={notice.tone === 'success' ? 'status' : 'alert'}
            className={`tw-flex tw-items-start tw-justify-between tw-gap-3 tw-rounded-lg tw-p-3 tw-text-sm ${
              notice.tone === 'success'
                ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
                : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              aria-label="Dismiss message"
              className="tw-border-0 tw-bg-transparent tw-text-inherit"
              onClick={() => setNotice(null)}
            >
              ×
            </button>
          </div>
        )}

        <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
          <div>
            <label htmlFor="nl-sender" className="form-label tw-text-sm tw-font-medium">
              Sender name <span className="tw-text-[var(--c-danger-ink)]">*</span>
            </label>
            <input
              id="nl-sender"
              className={`form-control tw-h-11 ${errors.senderName ? 'is-invalid' : ''}`}
              value={senderName}
              onChange={(event) => {
                setSenderName(event.target.value);
                if (errors.senderName) setErrors((prev) => ({ ...prev, senderName: undefined }));
              }}
            />
            {errors.senderName && <div className="invalid-feedback">{errors.senderName}</div>}
          </div>

          <div>
            <label htmlFor="nl-reply-to" className="form-label tw-text-sm tw-font-medium">
              Reply-to email <span className="tw-text-[var(--c-danger-ink)]">*</span>
            </label>
            <input
              id="nl-reply-to"
              type="email"
              className={`form-control tw-h-11 ${errors.replyToEmail ? 'is-invalid' : ''}`}
              value={replyToEmail}
              onChange={(event) => {
                setReplyToEmail(event.target.value);
                if (errors.replyToEmail) setErrors((prev) => ({ ...prev, replyToEmail: undefined }));
              }}
            />
            {errors.replyToEmail && <div className="invalid-feedback">{errors.replyToEmail}</div>}
          </div>
        </div>

        <div>
          <label htmlFor="nl-heading" className="form-label tw-text-sm tw-font-medium">
            Storefront signup heading <span className="tw-text-[var(--c-danger-ink)]">*</span>
          </label>
          <input
            id="nl-heading"
            className={`form-control tw-h-11 ${errors.signupHeading ? 'is-invalid' : ''}`}
            value={signupHeading}
            onChange={(event) => {
              setSignupHeading(event.target.value);
              if (errors.signupHeading) setErrors((prev) => ({ ...prev, signupHeading: undefined }));
            }}
          />
          {errors.signupHeading && <div className="invalid-feedback">{errors.signupHeading}</div>}
        </div>

        <div>
          <label htmlFor="nl-subtitle" className="form-label tw-text-sm tw-font-medium">
            Storefront signup subtitle
          </label>
          <textarea
            id="nl-subtitle"
            rows={2}
            className="form-control"
            value={signupSubtitle}
            onChange={(event) => setSignupSubtitle(event.target.value)}
          />
        </div>

        <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
          <div>
            <label htmlFor="nl-coupon" className="form-label tw-text-sm tw-font-medium">
              Welcome discount code
            </label>
            <input
              id="nl-coupon"
              className="form-control tw-h-11 tw-font-mono tw-uppercase"
              value={welcomeDiscountCode}
              onChange={(event) => setWelcomeDiscountCode(event.target.value)}
              placeholder="WELCOME10"
              maxLength={24}
            />
            <div className="tw-mt-1 tw-text-xs tw-text-muted">
              Optional coupon sent automatically to new subscribers.
            </div>
          </div>

          <div>
            <label htmlFor="nl-address" className="form-label tw-text-sm tw-font-medium">
              Compliance footer address
            </label>
            <input
              id="nl-address"
              className="form-control tw-h-11"
              value={footerAddress}
              onChange={(event) => setFooterAddress(event.target.value)}
              placeholder="Registered business address"
            />
          </div>
        </div>

        <div className="tw-flex tw-flex-col tw-gap-3 tw-border-t tw-border-solid tw-border-hair tw-pt-4">
          <div className="form-check form-switch tw-m-0">
            <input
              id="nl-double-optin"
              type="checkbox"
              className="form-check-input"
              checked={doubleOptIn}
              onChange={(event) => setDoubleOptIn(event.target.checked)}
            />
            <label htmlFor="nl-double-optin" className="form-check-label tw-text-sm">
              Require double opt-in confirmation email before adding to active list
            </label>
          </div>

          <div className="form-check form-switch tw-m-0">
            <input
              id="nl-welcome-email"
              type="checkbox"
              className="form-check-input"
              checked={sendWelcomeEmail}
              onChange={(event) => setSendWelcomeEmail(event.target.checked)}
            />
            <label htmlFor="nl-welcome-email" className="form-check-label tw-text-sm">
              Automatically send welcome email with discount code on signup
            </label>
          </div>

          <div className="form-check form-switch tw-m-0">
            <input
              id="nl-checkout-optin"
              type="checkbox"
              className="form-check-input"
              checked={checkoutOptInDefault}
              onChange={(event) => setCheckoutOptInDefault(event.target.checked)}
            />
            <label htmlFor="nl-checkout-optin" className="form-check-label tw-text-sm">
              Pre-check newsletter opt-in box on checkout page
            </label>
          </div>
        </div>

        <div>
          <Button variant="primary" type="submit" disabled={saving}>
            <Icon name="check" size={16} /> {saving ? 'Saving…' : 'Save Settings'}
          </Button>
        </div>
      </div>

      <div className="lg:tw-col-span-5">
        <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-5">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Storefront footer signup preview</div>
          <h3 className="tw-mt-3 tw-text-lg tw-font-semibold tw-text-ink">
            {signupHeading || 'Subscribe to our newsletter'}
          </h3>
          {signupSubtitle && (
            <p className="tw-mt-1.5 tw-text-sm tw-text-muted">{signupSubtitle}</p>
          )}
          <div className="tw-mt-4 tw-flex tw-gap-2">
            <input
              type="email"
              readOnly
              value=""
              placeholder="Enter your email address"
              aria-label="Preview email input"
              className="form-control tw-h-10 tw-bg-card"
            />
            <span className="tw-inline-flex tw-h-10 tw-shrink-0 tw-items-center tw-rounded-md tw-bg-[var(--c-brand)] tw-px-4 tw-text-xs tw-font-medium tw-text-[var(--c-brand-contrast)]">
              Subscribe
            </span>
          </div>
          <div className="tw-mt-3 tw-text-xs tw-text-muted">
            {doubleOptIn
              ? 'Confirmation link will be emailed before subscription activates.'
              : 'Subscribers are activated immediately upon submit.'}
            {sendWelcomeEmail && welcomeDiscountCode.trim()
              ? ` Welcome email includes code ${welcomeDiscountCode.trim().toUpperCase()}.`
              : ''}
          </div>
        </div>
      </div>
    </form>
  );
}

const NO_PARAMS = {};

export default function NewsletterSettingsTab() {
  const { data: settings, error, reload } = useResource(getNewsletterSettings, NO_PARAMS);

  if (error) {
    return <LoadError message="Unable to load newsletter settings." onRetry={reload} />;
  }
  if (!settings) {
    return <LoadingBlock label="Loading newsletter settings" className="tw-h-48" />;
  }

  return <SettingsForm key="newsletter-settings-form" initial={settings} onSaved={reload} />;
}
