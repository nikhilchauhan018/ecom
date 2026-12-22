import React, { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { SkipLink } from '../components/common/SkipLink';
import { DesktopHeader } from '../components/layout/DesktopHeader';
import { DesktopFooter } from '../components/layout/DesktopFooter';
import { BottomTabBar } from '../components/layout/BottomTabBar';
import { useSettings } from '../hooks/useSettings';
import { useAppearance } from '../hooks/useAppearance';
import {
  buildStorefrontThemeVars,
  safeAppearanceUrl,
  sanitizeCustomHtml,
} from '../../admin/features/appearance/appearanceUtils';
import {
  getMaintenanceSnapshot,
  subscribeMaintenance,
} from '../../admin/services/api/tools';
import { StorefrontAppearanceEffects } from '../features/appearance/StorefrontAppearanceEffects';
import { StorefrontLocationBar } from '../features/locations/StorefrontLocationBar';
import '../styles/storefront.css';

/**
 * Shell layout for the customer-facing storefront.
 * Renders Announcement Bar, DesktopHeader, DesktopFooter, BottomTabBar,
 * and live Admin Appearance theme tokens & custom code slots.
 */
export function StoreLayout() {
  const location = useLocation();
  useSettings();
  const appearance = useAppearance();
  const [maintenance, setMaintenance] = useState(() => getMaintenanceSnapshot());
  const isProductPage = location.pathname.startsWith('/product/');

  useEffect(() => {
    return subscribeMaintenance(() => setMaintenance(getMaintenanceSnapshot()));
  }, []);

  const themeVars = useMemo(
    () => buildStorefrontThemeVars(appearance.theme),
    [appearance.theme],
  );

  if (maintenance?.enabled) {
    return (
      <div
        className="storefront-root tw-flex tw-min-h-screen tw-flex-col tw-items-center tw-justify-center tw-bg-[var(--c-page)] tw-px-6 tw-text-center tw-text-[var(--c-ink)]"
        style={{
          ...themeVars,
          fontFamily: themeVars['--store-font-family'],
        }}
      >
        <div className="tw-max-w-md tw-space-y-4 tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-8">
          <div className="tw-text-sm tw-font-semibold tw-text-[var(--brand)]">
            {appearance.theme?.storeName || 'Our Store'}
          </div>
          <h1 className="tw-m-0 tw-text-2xl tw-font-semibold tw-text-[var(--c-ink)]">
            {maintenance.headline || 'We will be right back'}
          </h1>
          <p className="tw-m-0 tw-text-sm tw-leading-relaxed tw-text-[var(--c-muted)]">
            {maintenance.message}
          </p>
          {maintenance.expectedReturn && (
            <p className="tw-m-0 tw-pt-1 tw-text-sm tw-font-medium tw-text-[var(--c-ink)]">
              Expected back: {maintenance.expectedReturn}
            </p>
          )}
        </div>
      </div>
    );
  }

  const announcement = appearance.theme?.announcement;
  const headerHtml = appearance.customCode?.enableHtml
    ? sanitizeCustomHtml(appearance.customCode.headerHtml)
    : '';
  const footerHtml = appearance.customCode?.enableHtml
    ? sanitizeCustomHtml(appearance.customCode.footerHtml)
    : '';

  return (
    <div
      className="storefront-root tw-min-h-screen tw-flex tw-flex-col tw-relative tw-bg-[var(--c-page)] tw-text-[var(--c-ink)]"
      style={{
        ...themeVars,
        fontFamily: themeVars['--store-font-family'],
      }}
    >
      <StorefrontAppearanceEffects
        theme={appearance.theme}
        customCode={appearance.customCode}
      />
      <SkipLink />

      {announcement?.enabled && announcement?.text && (
        <div
          className="tw-w-full tw-px-4 tw-py-2 tw-text-center tw-text-xs tw-font-medium"
          style={{
            backgroundColor: announcement.bgColor || 'var(--brand)',
            color: announcement.textColor || 'var(--brand-contrast)',
          }}
        >
          <span>{announcement.text}</span>
          {announcement.ctaLabel && (
            <Link
              to={safeAppearanceUrl(announcement.ctaUrl, '/shop')}
              className="tw-ml-2 tw-underline tw-font-semibold"
              style={{ color: announcement.textColor || 'var(--brand-contrast)' }}
            >
              {announcement.ctaLabel}
            </Link>
          )}
        </div>
      )}

      {headerHtml && (
        <div
          className="storefront-custom-header-html"
          dangerouslySetInnerHTML={{ __html: headerHtml }}
        />
      )}

      <DesktopHeader />
      <StorefrontLocationBar />
      <main id="main-content" className="tw-flex-1 pb-bottom-bar lg:tw-pb-0" tabIndex={-1}>
        <Outlet />
      </main>

      {footerHtml && (
        <div
          className="storefront-custom-footer-html"
          dangerouslySetInnerHTML={{ __html: footerHtml }}
        />
      )}

      <DesktopFooter />
      {!isProductPage && <BottomTabBar />}
    </div>
  );
}

export default StoreLayout;
