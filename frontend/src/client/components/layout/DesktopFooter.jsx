import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings } from '../../hooks/useSettings';
import { useAppearance } from '../../hooks/useAppearance';
import { useT } from '../../hooks/useT';
import { safeHttpUrl } from '../../utils/safeUrl';
import { safeAppearanceUrl, safeAssetSrc } from '../../../admin/features/appearance/appearanceUtils';
import {
  getPublicNewsletterConfig,
  subscribeStorefrontNewsletter,
} from '../../../admin/services/api/newsletters';

const CURRENT_YEAR = new Date().getFullYear();

/**
 * Responsive Desktop Footer (rendered on lg: breakpoints and above).
 */
export function DesktopFooter() {
  const settings = useSettings();
  const appearance = useAppearance();
  const { t } = useT();

  const [newsletterMeta, setNewsletterMeta] = useState(null);
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    let active = true;
    getPublicNewsletterConfig()
      .then((data) => {
        if (active) setNewsletterMeta(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSubscribe = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await subscribeStorefrontNewsletter({ email, source: 'footer_form' });
      const codeNote = res.welcomeDiscountCode ? ` Use code ${res.welcomeDiscountCode} at checkout.` : '';
      setFeedback({
        tone: 'success',
        text: res.pendingConfirmation
          ? `Thanks for signing up! Please check your inbox to confirm your subscription.${codeNote}`
          : res.alreadySubscribed
            ? `You're already subscribed!${codeNote}`
            : `Welcome aboard!${codeNote}`,
      });
      setEmail('');
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err?.message || 'Unable to subscribe right now.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const storeName = appearance.theme?.storeName || settings.storeName;
  const logoSrc = safeAssetSrc(appearance.theme?.logoUrl || settings.logo?.src || '');
  const shopLinks = (appearance.menus?.footerShop || []).filter((item) => item.enabled !== false);
  const supportLinks = (appearance.menus?.footerSupport || []).filter((item) => item.enabled !== false);
  const rawSocialLinks = appearance.menus?.social?.length ? appearance.menus.social : settings.social || [];
  const socialLinks = rawSocialLinks
    .map((item) => ({ ...item, safeHref: safeHttpUrl(item.url, '') }))
    .filter((item) => Boolean(item.safeHref));
  const description =
    appearance.menus?.footerDescription || t('footer.aboutDescription', { storeName });

  return (
    <footer className="tw-hidden lg:tw-block tw-bg-[var(--c-card)] tw-border-t tw-border-[var(--c-hair)] tw-mt-24 tw-text-ink">
      <div className="tw-max-w-7xl tw-mx-auto tw-px-8 tw-pt-16 tw-pb-12">
        <div className="tw-grid tw-grid-cols-4 tw-gap-12">
          {/* Column 1: Brand & Philosophy */}
          <div className="tw-flex tw-flex-col tw-gap-4">
            <div className="tw-flex tw-items-center tw-gap-2.5">
              {logoSrc ? (
                <img src={logoSrc} alt={storeName} className="tw-h-7 tw-w-auto tw-object-contain" />
              ) : (
                <div className="tw-w-8 tw-h-8 tw-rounded-full tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)] tw-flex tw-items-center tw-justify-center tw-font-bold tw-text-xs">
                  {storeName ? storeName.charAt(0).toUpperCase() : 'A'}
                </div>
              )}
              <span className="tw-font-bold tw-text-base tw-tracking-tight">
                {storeName}
              </span>
            </div>
            <p className="tw-text-xs tw-text-muted tw-leading-relaxed">
              {description}
            </p>
            <div className="tw-mt-2 tw-flex tw-flex-col tw-gap-2 tw-text-xs tw-text-muted">
              <span className="tw-flex tw-items-center tw-gap-2">
                <span className="tw-text-[var(--brand)]">✓</span> {t('footer.freeShipping')}
              </span>
              <span className="tw-flex tw-items-center tw-gap-2">
                <span className="tw-text-[var(--brand)]">✓</span> {t('footer.easyReturns')}
              </span>
            </div>
          </div>

          {/* Column 2: Quick Links */}
          <div className="tw-flex tw-flex-col tw-gap-3">
            <h3 className="tw-text-xs tw-font-bold tw-uppercase tw-tracking-wider tw-text-ink">
              {appearance.menus?.footerShopTitle || t('footer.linksTitle')}
            </h3>
            <ul className="tw-flex tw-flex-col tw-gap-2 tw-list-none tw-p-0 tw-m-0 tw-text-xs tw-text-muted">
              {shopLinks.map((item) => (
                <li key={item.id || item.url}>
                  <Link
                    to={safeAppearanceUrl(item.url, '/shop')}
                    className="hover:tw-text-ink hover:tw-underline"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Customer Care */}
          <div className="tw-flex tw-flex-col tw-gap-3">
            <h3 className="tw-text-xs tw-font-bold tw-uppercase tw-tracking-wider tw-text-ink">
              {appearance.menus?.footerSupportTitle || t('footer.supportTitle')}
            </h3>
            <ul className="tw-flex tw-flex-col tw-gap-2 tw-list-none tw-p-0 tw-m-0 tw-text-xs tw-text-muted">
              {supportLinks.map((item) => (
                <li key={item.id || item.url}>
                  <Link
                    to={safeAppearanceUrl(item.url, '/account')}
                    className="hover:tw-text-ink hover:tw-underline"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              {settings.supportPhone && (
                <li className="tw-pt-2 tw-font-medium tw-text-ink">
                  {t('footer.supportPhoneLabel', { phone: settings.supportPhone })}
                </li>
              )}
            </ul>
          </div>

          {/* Column 4: Newsletter & Social */}
          <div className="tw-flex tw-flex-col tw-gap-3">
            <h3 className="tw-text-xs tw-font-bold tw-uppercase tw-tracking-wider tw-text-ink">
              {newsletterMeta?.signupHeading || 'Stay in the loop'}
            </h3>
            <p className="tw-m-0 tw-text-xs tw-text-muted tw-leading-relaxed">
              {newsletterMeta?.signupSubtitle || 'Follow our seasonal releases and subscriber-only edits.'}
            </p>
            <form onSubmit={handleSubscribe} className="tw-flex tw-gap-2" noValidate>
              <input
                type="email"
                required
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (feedback) setFeedback(null);
                }}
                placeholder="Enter your email"
                aria-label="Email address for newsletter"
                className="tw-flex-1 tw-min-w-0 tw-h-9 tw-rounded-full tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-px-3.5 tw-text-xs tw-text-ink"
              />
              <button
                type="submit"
                disabled={submitting}
                className="tw-h-9 tw-px-4 tw-rounded-full tw-border-0 tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)] tw-text-xs tw-font-semibold hover:tw-opacity-90 disabled:tw-opacity-50 tw-shrink-0"
              >
                {submitting ? '…' : 'Join'}
              </button>
            </form>
            {feedback && (
              <p
                role="status"
                className={`tw-m-0 tw-text-xs ${
                  feedback.tone === 'error' ? 'tw-text-[var(--c-danger)]' : 'tw-text-[#176335]'
                }`}
              >
                {feedback.text}
              </p>
            )}
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-mt-1">
              {socialLinks.map((item, idx) => (
                <a
                  key={item.id || idx}
                  href={item.safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tw-px-3 tw-py-1.5 tw-rounded-full tw-bg-white tw-border tw-border-[var(--c-hair)] tw-text-xs tw-font-medium tw-text-ink hover:tw-bg-[var(--brand)] hover:tw-text-[var(--brand-contrast)] tw-transition-colors tw-no-underline"
                >
                  {item.platform}
                </a>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom copyright & attribution */}
        <div className="tw-mt-12 tw-pt-8 tw-border-t tw-border-[var(--c-hair)] tw-flex tw-items-center tw-justify-between tw-text-xs tw-text-muted">
          <p>© {CURRENT_YEAR} {storeName}. {t('footer.rights')}</p>
          <div className="tw-flex tw-items-center tw-gap-4">
            <span>SSL Encrypted</span>
            <span>•</span>
            <span>Worldwide Delivery</span>
            <span>•</span>
            <span>Eco-Friendly Packaging</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default React.memo(DesktopFooter);
