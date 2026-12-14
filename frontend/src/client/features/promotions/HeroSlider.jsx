import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getPublishedSliderByPlacement,
  resolveSliderImageUrl,
} from '../../../admin/services/api/sliders';
import { safeAppearanceUrl, safeAssetSrc } from '../../../admin/features/appearance/appearanceUtils';
import { HeroBanner } from '../home/components/HeroBanner';
import { TopBar } from '../home/components/TopBar';

function isExternalUrl(url) {
  return /^https?:\/\//i.test(String(url || '').trim());
}

function SlideCta({ ctaLabel, ctaUrl, openInNewTab }) {
  if (!ctaLabel) return null;
  const href = safeAppearanceUrl(ctaUrl, '/shop');
  const classes =
    'touch-target tw-mt-1 tw-inline-flex tw-items-center tw-gap-2 tw-px-6 tw-py-2.5 tw-rounded-full tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)] tw-font-medium tw-text-sm tw-shadow-sm hover:tw-opacity-90 tw-transition-opacity tw-no-underline';

  if (isExternalUrl(href) || openInNewTab) {
    return (
      <a
        href={href}
        target={openInNewTab ? '_blank' : undefined}
        rel={openInNewTab ? 'noopener noreferrer' : undefined}
        className={classes}
      >
        <span>{ctaLabel}</span>
        <span aria-hidden="true">→</span>
      </a>
    );
  }

  return (
    <Link to={href} className={classes}>
      <span>{ctaLabel}</span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}

/**
 * Storefront Hero / Promo Slider synced live with Admin -> Sliders.
 * Falls back gracefully to static HeroBanner when no published slider exists.
 */
export function HeroSlider({
  placement = 'home_hero_slider',
  fallbackHero = null,
  compact = false,
  className = '',
}) {
  const [sliderState, setSliderState] = useState({ placement: null, slider: null });
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let active = true;
    getPublishedSliderByPlacement(placement)
      .then((data) => {
        if (!active) return;
        setSliderState({ placement, slider: data });
        setActiveIndex(0);
      })
      .catch(() => {
        if (active) setSliderState({ placement, slider: null });
      });
    return () => {
      active = false;
    };
  }, [placement]);

  const slider = sliderState.placement === placement ? sliderState.slider : null;
  const slides = slider?.slides || [];
  const total = slides.length;
  const safeIndex = total > 0 ? activeIndex % total : 0;

  useEffect(() => {
    if (!slider || !slider.autoplay || total <= 1 || paused) return undefined;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return undefined;
    }

    const delayMs = Math.max(2000, Number(slider.autoplaySpeed) || 5000);
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => {
        if (prev + 1 >= total) {
          return slider.infiniteLoop ? 0 : prev;
        }
        return prev + 1;
      });
    }, delayMs);

    return () => window.clearInterval(timer);
  }, [slider, total, paused]);

  if (!slider || total === 0) {
    return fallbackHero ? <HeroBanner hero={fallbackHero} /> : null;
  }

  const current = slides[safeIndex];
  const desktopImgSrc = safeAssetSrc(resolveSliderImageUrl(current.imageUrl));
  const mobileImgSrc = safeAssetSrc(resolveSliderImageUrl(current.mobileImageUrl));
  const imgSrc = desktopImgSrc || mobileImgSrc;
  const backdrop = /^#[0-9a-f]{3,8}$/i.test(String(current.backdropColor || '').trim())
    ? current.backdropColor
    : '#cbd5cf';

  const canPrev = slider.infiniteLoop || safeIndex > 0;
  const canNext = slider.infiniteLoop || safeIndex < total - 1;

  const goPrev = () => {
    setActiveIndex((prev) => {
      if (prev <= 0) return slider.infiniteLoop ? total - 1 : 0;
      return prev - 1;
    });
  };

  const goNext = () => {
    setActiveIndex((prev) => {
      if (prev + 1 >= total) return slider.infiniteLoop ? 0 : prev;
      return prev + 1;
    });
  };

  const containerClasses = compact
    ? `tw-relative tw-w-full tw-min-h-[220px] sm:tw-min-h-[260px] tw-rounded-2xl tw-overflow-hidden tw-border tw-border-[var(--c-line)] ${className}`
    : `tw-relative tw-w-full hero-container tw-overflow-hidden ${className}`;

  const HeadingTag = compact ? 'h2' : 'h1';

  return (
    <section
      aria-roledescription="carousel"
      aria-label={slider.name || 'Featured promotions'}
      className={containerClasses}
      style={{ backgroundColor: backdrop }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {!compact && (
        <div className="lg:tw-hidden">
          <TopBar />
        </div>
      )}

      {/* Slide Backdrop & Image */}
      <div className="tw-absolute tw-inset-0 tw-w-full tw-h-full">
        {imgSrc ? (
          <picture key={current.id} className="tw-block tw-w-full tw-h-full">
            {mobileImgSrc && <source media="(max-width: 767px)" srcSet={mobileImgSrc} />}
            <img
              src={imgSrc}
              alt={current.imageAlt || current.title}
              referrerPolicy="no-referrer"
              className="tw-w-full tw-h-full tw-object-cover tw-transition-opacity tw-duration-300"
            />
          </picture>
        ) : (
          <div
            className="tw-w-full tw-h-full"
            style={{
              background: `linear-gradient(135deg, ${backdrop} 0%, rgba(17,24,39,0.72) 100%)`,
            }}
          />
        )}
        <div className="tw-absolute tw-inset-0 tw-bg-gradient-to-t tw-from-black/65 tw-via-black/25 tw-to-black/15" />
      </div>

      {/* Content Overlay */}
      <div
        className={
          compact
            ? 'tw-relative tw-z-10 tw-flex tw-flex-col tw-justify-end tw-min-h-[220px] sm:tw-min-h-[260px] tw-p-6 sm:tw-p-8'
            : 'tw-absolute tw-bottom-12 lg:tw-bottom-16 tw-left-0 tw-right-0 tw-px-5 lg:tw-px-8 tw-z-10 tw-max-w-md tw-mx-auto lg:tw-max-w-7xl'
        }
      >
        <div className="tw-flex tw-flex-col tw-items-start tw-gap-2.5 lg:tw-gap-3.5 tw-max-w-2xl">
          {current.eyebrow && (
            <p className="tw-m-0 tw-text-xs lg:tw-text-sm tw-font-semibold tw-uppercase tw-tracking-[0.14em] tw-text-white/90">
              {current.eyebrow}
            </p>
          )}

          <HeadingTag
            className={
              compact
                ? 'tw-m-0 tw-text-2xl sm:tw-text-3xl tw-font-semibold tw-text-white tw-leading-tight'
                : 'tw-m-0 tw-text-2xl sm:tw-text-3xl lg:tw-text-5xl tw-font-semibold tw-text-white tw-leading-tight tw-whitespace-pre-line'
            }
          >
            {current.title}
          </HeadingTag>

          {current.subtitle && (
            <p className="tw-m-0 tw-text-sm lg:tw-text-base tw-text-white/85 tw-max-w-xl tw-leading-relaxed">
              {current.subtitle}
            </p>
          )}

          <SlideCta
            ctaLabel={current.ctaLabel}
            ctaUrl={current.ctaUrl}
            openInNewTab={current.openInNewTab}
          />
        </div>
      </div>

      {/* Controls: Prev / Next + Dots */}
      {total > 1 && (
        <>
          {slider.showArrows && (
            <div className="tw-absolute tw-right-4 lg:tw-right-8 tw-bottom-12 lg:tw-bottom-16 tw-z-20 tw-hidden sm:tw-flex tw-items-center tw-gap-2">
              <span className="tw-text-xs tw-font-medium tw-text-white/85 tw-tabular-nums tw-mr-1">
                {String(safeIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={goPrev}
                disabled={!canPrev}
                aria-label="Previous slide"
                className="tw-w-9 tw-h-9 tw-rounded-full tw-bg-black/40 tw-text-white tw-border tw-border-white/30 tw-flex tw-items-center tw-justify-center hover:tw-bg-black/65 disabled:tw-opacity-35 tw-transition-colors"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={goNext}
                disabled={!canNext}
                aria-label="Next slide"
                className="tw-w-9 tw-h-9 tw-rounded-full tw-bg-black/40 tw-text-white tw-border tw-border-white/30 tw-flex tw-items-center tw-justify-center hover:tw-bg-black/65 disabled:tw-opacity-35 tw-transition-colors"
              >
                ›
              </button>
            </div>
          )}

          {slider.showDots && (
            <div
              className="tw-absolute tw-bottom-4 tw-left-1/2 -tw-translate-x-1/2 tw-z-20 tw-flex tw-items-center tw-gap-2"
              role="tablist"
              aria-label="Choose a slide"
            >
              {slides.map((slide, idx) => {
                const isCurrent = idx === safeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    aria-label={`Go to slide ${idx + 1}: ${slide.title}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`tw-h-2 tw-rounded-full tw-transition-all tw-border-0 ${
                      isCurrent ? 'tw-w-7 tw-bg-white' : 'tw-w-2 tw-bg-white/45 hover:tw-bg-white/75'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default HeroSlider;
