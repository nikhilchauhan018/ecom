import { useState } from 'react';
import { resolveAdImageUrl } from '../../../services/api/ads';
import { getPlacementMeta } from '../adUtils';

export default function AdLivePreview({ ad }) {
  const [viewport, setViewport] = useState('desktop');
  const placement = getPlacementMeta(ad.placement);
  const isHero = ad.placement === 'home_hero';
  const activeImage = resolveAdImageUrl(
    viewport === 'mobile' && ad.mobileImageUrl ? ad.mobileImageUrl : ad.imageUrl,
  );
  const backdrop = ad.backdropColor || placement.defaultColor;

  return (
    <div className="tw-space-y-3">
      <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2">
        <div>
          <div className="tw-text-xs tw-font-semibold tw-uppercase tw-tracking-wide tw-text-muted">
            Storefront live preview · {placement.shortLabel}
          </div>
          <div className="tw-text-xs tw-text-muted">
            Recommended {viewport === 'desktop' ? `Desktop ${placement.desktopSize}` : `Mobile ${placement.mobileSize}`}
          </div>
        </div>
        <div className="tw-inline-flex tw-rounded-lg tw-border tw-border-solid tw-border-line tw-bg-page tw-p-0.5">
          {['desktop', 'mobile'].map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewport(mode)}
              className={`tw-rounded-md tw-border-0 tw-px-3 tw-py-1 tw-text-xs tw-font-medium tw-capitalize ${
                viewport === mode
                  ? 'tw-bg-brand tw-text-white'
                  : 'tw-bg-transparent tw-text-muted hover:tw-text-ink'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      <div className={`tw-mx-auto tw-transition-all ${viewport === 'mobile' ? 'tw-max-w-[340px]' : 'tw-w-full'}`}>
        {isHero ? (
          <div
            className={`tw-relative tw-overflow-hidden tw-rounded-xl tw-border tw-border-solid tw-border-line ${
              viewport === 'mobile' ? 'tw-h-[360px]' : 'tw-h-[260px]'
            }`}
            style={{ backgroundColor: backdrop }}
          >
            {activeImage && (
              <img
                src={activeImage}
                alt={ad.imageAlt || ad.title || 'Ad preview'}
                className="tw-absolute tw-inset-0 tw-h-full tw-w-full tw-object-cover"
              />
            )}
            <div className="tw-absolute tw-inset-0 tw-bg-gradient-to-t tw-from-black/50 tw-via-black/15 tw-to-black/10" />
            <div className="tw-absolute tw-inset-x-0 tw-bottom-0 tw-z-10 tw-p-5 sm:tw-p-6">
              <div className="tw-flex tw-flex-col tw-items-start tw-gap-2">
                {ad.eyebrow && (
                  <span className="tw-inline-flex tw-items-center tw-rounded-full tw-bg-white/90 tw-px-3 tw-py-1 tw-text-xs tw-font-medium tw-text-[#17181a]">
                    {ad.eyebrow}
                  </span>
                )}
                <div className="tw-whitespace-pre-line tw-text-xl tw-font-semibold tw-leading-tight tw-text-white sm:tw-text-2xl">
                  {ad.title || 'Headline appears here'}
                </div>
                {ad.subtitle && (
                  <p className="tw-max-w-lg tw-text-xs tw-text-white/90">
                    {ad.subtitle}
                  </p>
                )}
                {ad.ctaLabel && (
                  <span className="tw-mt-1 tw-inline-flex tw-items-center tw-rounded-full tw-bg-brand tw-px-5 tw-py-2 tw-text-xs tw-font-medium tw-text-white">
                    {ad.ctaLabel}
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div
            className="tw-relative tw-overflow-hidden tw-rounded-xl tw-border tw-border-solid tw-border-line"
            style={{ backgroundColor: backdrop }}
          >
            {activeImage && (
              <img
                src={activeImage}
                alt={ad.imageAlt || ad.title || 'Banner preview'}
                className="tw-absolute tw-inset-0 tw-h-full tw-w-full tw-object-cover"
              />
            )}
            {activeImage && (
              <div className="tw-absolute tw-inset-0 tw-bg-gradient-to-r tw-from-black/55 tw-via-black/25 tw-to-transparent" />
            )}
            <div
              className={`tw-relative tw-z-10 tw-flex tw-flex-col tw-justify-between tw-gap-4 tw-p-5 ${
                viewport === 'desktop' ? 'sm:tw-flex-row sm:tw-items-center sm:tw-p-6' : ''
              }`}
            >
              <div className="tw-space-y-1.5">
                {ad.eyebrow && (
                  <span className="tw-inline-flex tw-items-center tw-rounded-full tw-bg-white/90 tw-px-2.5 tw-py-0.5 tw-text-[11px] tw-font-medium tw-text-[#17181a]">
                    {ad.eyebrow}
                  </span>
                )}
                <div
                  className={`tw-whitespace-pre-line tw-text-lg tw-font-semibold tw-leading-snug ${
                    activeImage ? 'tw-text-white' : 'tw-text-[#17181a]'
                  }`}
                >
                  {ad.title || 'Campaign headline'}
                </div>
                {ad.subtitle && (
                  <p className={`tw-max-w-md tw-text-xs ${activeImage ? 'tw-text-white/90' : 'tw-text-[#3d4045]'}`}>
                    {ad.subtitle}
                  </p>
                )}
              </div>
              {ad.ctaLabel && (
                <span className="tw-inline-flex tw-w-fit tw-shrink-0 tw-items-center tw-rounded-full tw-bg-brand tw-px-5 tw-py-2 tw-text-xs tw-font-medium tw-text-white">
                  {ad.ctaLabel}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
