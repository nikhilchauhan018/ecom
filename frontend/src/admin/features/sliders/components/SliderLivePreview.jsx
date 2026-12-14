import { useState } from 'react';
import Icon from '../../../components/ui/Icon';
import { safeAssetSrc } from '../../appearance/appearanceUtils';
import { resolveSliderImageUrl } from '../../../services/api/sliders';
import { getSliderPlacementMeta } from '../sliderUtils';

export default function SliderLivePreview({ slider }) {
  const [viewport, setViewport] = useState('desktop');
  const [rawIndex, setRawIndex] = useState(0);

  const placement = getSliderPlacementMeta(slider.placement);
  const activeSlides = (slider.slides || []).filter((slide) => slide.active);
  const previewSlides = activeSlides.length ? activeSlides : (slider.slides || []);
  const currentIndex = previewSlides.length ? rawIndex % previewSlides.length : 0;
  const slide = previewSlides[currentIndex] || null;

  const goPrev = () => {
    if (!previewSlides.length) return;
    setRawIndex((current) => (current - 1 + previewSlides.length) % previewSlides.length);
  };

  const goNext = () => {
    if (!previewSlides.length) return;
    setRawIndex((current) => (current + 1) % previewSlides.length);
  };

  const rawImageSrc = slide
    ? (viewport === 'mobile' && slide.mobileImageUrl ? slide.mobileImageUrl : slide.imageUrl)
    : '';
  const imageSrc = safeAssetSrc(resolveSliderImageUrl(rawImageSrc));

  return (
    <div className="tw-space-y-3">
      <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2">
        <div>
          <div className="tw-text-xs tw-font-semibold tw-uppercase tw-tracking-wide tw-text-muted">
            Interactive carousel preview · {placement.label}
          </div>
          <div className="tw-text-xs tw-text-muted">
            {previewSlides.length
              ? `Slide ${currentIndex + 1} of ${previewSlides.length} (${activeSlides.length} active) · ${viewport === 'desktop' ? placement.desktopSize : placement.mobileSize}`
              : 'Add slides below to preview your rotating hero carousel.'}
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
        {!slide ? (
          <div className="tw-flex tw-h-[240px] tw-flex-col tw-items-center tw-justify-center tw-rounded-xl tw-border tw-border-dashed tw-border-field tw-bg-page tw-text-center tw-text-muted">
            <Icon name="image" size={28} className="tw-mb-2" />
            <p className="tw-text-sm">No slides yet — click &ldquo;Add Slide&rdquo; to create your first hero slide.</p>
          </div>
        ) : (
          <div
            className={`tw-relative tw-overflow-hidden tw-rounded-xl tw-border tw-border-solid tw-border-line ${
              viewport === 'mobile' ? 'tw-h-[360px]' : 'tw-h-[280px]'
            }`}
            style={{ backgroundColor: slide.backdropColor || '#cbd5cf' }}
          >
            {imageSrc && (
              <img
                src={imageSrc}
                alt={slide.imageAlt || slide.title}
                className="tw-absolute tw-inset-0 tw-h-full tw-w-full tw-object-cover"
              />
            )}
            <div className="tw-absolute tw-inset-0 tw-bg-gradient-to-t tw-from-black/50 tw-via-black/15 tw-to-black/10" />

            {slider.showArrows && previewSlides.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous slide"
                  onClick={goPrev}
                  className="tw-absolute tw-left-3 tw-top-1/2 tw-z-20 tw-inline-flex tw-h-9 tw-w-9 -tw-translate-y-1/2 tw-items-center tw-justify-center tw-rounded-full tw-border-0 tw-bg-black/45 tw-text-white hover:tw-bg-black/65"
                >
                  ‹
                </button>
                <button
                  type="button"
                  aria-label="Next slide"
                  onClick={goNext}
                  className="tw-absolute tw-right-3 tw-top-1/2 tw-z-20 tw-inline-flex tw-h-9 tw-w-9 -tw-translate-y-1/2 tw-items-center tw-justify-center tw-rounded-full tw-border-0 tw-bg-black/45 tw-text-white hover:tw-bg-black/65"
                >
                  ›
                </button>
              </>
            )}

            <div className="tw-absolute tw-inset-x-0 tw-bottom-8 tw-z-10 tw-px-6">
              <div className="tw-flex tw-flex-col tw-items-start tw-gap-2">
                {slide.eyebrow && (
                  <span className="tw-inline-flex tw-items-center tw-rounded-full tw-bg-white/90 tw-px-3 tw-py-1 tw-text-xs tw-font-medium tw-text-[#17181a]">
                    {slide.eyebrow}
                  </span>
                )}
                <div className="tw-whitespace-pre-line tw-text-xl tw-font-semibold tw-leading-tight tw-text-white sm:tw-text-3xl">
                  {slide.title}
                </div>
                {slide.subtitle && (
                  <p className="tw-max-w-lg tw-text-xs tw-text-white/90">{slide.subtitle}</p>
                )}
                {slide.ctaLabel && (
                  <span className="tw-mt-1 tw-inline-flex tw-items-center tw-rounded-full tw-bg-brand tw-px-5 tw-py-2 tw-text-xs tw-font-medium tw-text-white">
                    {slide.ctaLabel}
                  </span>
                )}
              </div>
            </div>

            {slider.showDots && previewSlides.length > 1 && (
              <div className="tw-absolute tw-inset-x-0 tw-bottom-3 tw-z-20 tw-flex tw-justify-center tw-gap-1.5">
                {previewSlides.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`Go to slide ${idx + 1}`}
                    onClick={() => setRawIndex(idx)}
                    className={`tw-h-2 tw-rounded-full tw-border-0 tw-p-0 tw-transition-all ${
                      idx === currentIndex ? 'tw-w-6 tw-bg-white' : 'tw-w-2 tw-bg-white/50'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
