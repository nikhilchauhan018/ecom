import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  listPublishedAdsByPlacement,
  recordAdClick,
  recordAdImpression,
  resolveAdImageUrl,
} from '../../../admin/services/api/ads';
import { safeAppearanceUrl, safeAssetSrc } from '../../../admin/features/appearance/appearanceUtils';

function isExternalUrl(url) {
  return /^https?:\/\//i.test(String(url || '').trim());
}

/**
 * Editorial Ad / Promotional Banner slot synced live with Admin -> Ads.
 * Renders nothing when no published ad exists for the requested placement.
 */
export function AdBannerSlot({ placement, className = '' }) {
  const [adState, setAdState] = useState({ placement: null, ad: null });
  const recordedIds = useRef(new Set());

  useEffect(() => {
    let active = true;
    listPublishedAdsByPlacement(placement)
      .then((ads) => {
        if (!active) return;
        const primary = Array.isArray(ads) && ads.length > 0 ? ads[0] : null;
        setAdState({ placement, ad: primary });
        if (primary && !recordedIds.current.has(primary.id)) {
          recordedIds.current.add(primary.id);
          recordAdImpression(primary.id);
        }
      })
      .catch(() => {
        if (active) setAdState({ placement, ad: null });
      });

    return () => {
      active = false;
    };
  }, [placement]);

  const ad = adState.placement === placement ? adState.ad : null;
  if (!ad) return null;

  const imgSrc = safeAssetSrc(resolveAdImageUrl(ad.imageUrl || ad.mobileImageUrl));
  const href = safeAppearanceUrl(ad.ctaUrl, '/shop');
  const backdrop = /^#[0-9a-f]{3,8}$/i.test(String(ad.backdropColor || '').trim())
    ? ad.backdropColor
    : '#f3f1ec';
  const hasImage = Boolean(imgSrc);

  const handleClick = () => {
    recordAdClick(ad.id);
  };

  const ctaClasses = hasImage
    ? 'tw-inline-flex tw-items-center tw-gap-2 tw-px-5 tw-py-2.5 tw-rounded-full tw-bg-white tw-text-[#111827] tw-text-sm tw-font-semibold hover:tw-opacity-90 tw-transition-opacity tw-no-underline tw-shrink-0'
    : 'tw-inline-flex tw-items-center tw-gap-2 tw-px-5 tw-py-2.5 tw-rounded-full tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)] tw-text-sm tw-font-semibold hover:tw-opacity-90 tw-transition-opacity tw-no-underline tw-shrink-0';

  const ctaElement = ad.ctaLabel ? (
    isExternalUrl(href) || ad.openInNewTab ? (
      <a
        href={href}
        target={ad.openInNewTab ? '_blank' : undefined}
        rel={ad.openInNewTab ? 'noopener noreferrer' : undefined}
        onClick={handleClick}
        className={ctaClasses}
      >
        <span>{ad.ctaLabel}</span>
        <span aria-hidden="true">→</span>
      </a>
    ) : (
      <Link to={href} onClick={handleClick} className={ctaClasses}>
        <span>{ad.ctaLabel}</span>
        <span aria-hidden="true">→</span>
      </Link>
    )
  ) : null;

  return (
    <aside
      aria-label={ad.name || ad.title || 'Promotional banner'}
      className={`tw-relative tw-overflow-hidden tw-rounded-2xl tw-border tw-border-[var(--c-line)] ${className}`}
      style={{ backgroundColor: backdrop }}
    >
      {hasImage && (
        <div className="tw-absolute tw-inset-0">
          <img
            src={imgSrc}
            alt={ad.imageAlt || ad.title || ad.name}
            referrerPolicy="no-referrer"
            className="tw-w-full tw-h-full tw-object-cover"
          />
          <div className="tw-absolute tw-inset-0 tw-bg-gradient-to-r tw-from-black/75 tw-via-black/50 tw-to-black/25" />
        </div>
      )}

      <div className="tw-relative tw-z-10 tw-flex tw-flex-col sm:tw-flex-row sm:tw-items-center sm:tw-justify-between tw-gap-4 tw-p-5 sm:tw-px-8 sm:tw-py-6">
        <div className="tw-flex tw-flex-col tw-gap-1.5 tw-max-w-2xl">
          {ad.eyebrow && (
            <span
              className={`tw-text-[11px] tw-font-semibold tw-uppercase tw-tracking-[0.14em] ${
                hasImage ? 'tw-text-white/85' : 'tw-text-[var(--c-muted)]'
              }`}
            >
              {ad.eyebrow}
            </span>
          )}
          <h2
            className={`tw-m-0 tw-text-lg sm:tw-text-2xl tw-font-semibold tw-leading-snug ${
              hasImage ? 'tw-text-white' : 'tw-text-[var(--c-ink)]'
            }`}
          >
            {ad.title || ad.name}
          </h2>
          {ad.subtitle && (
            <p
              className={`tw-m-0 tw-text-sm tw-leading-relaxed ${
                hasImage ? 'tw-text-white/85' : 'tw-text-[var(--c-muted)]'
              }`}
            >
              {ad.subtitle}
            </p>
          )}
        </div>

        {ctaElement}
      </div>
    </aside>
  );
}

export default AdBannerSlot;
