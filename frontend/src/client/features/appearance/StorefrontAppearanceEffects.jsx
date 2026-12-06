import { useEffect } from 'react';
import {
  safeAssetSrc,
  sanitizeCustomCss,
} from '../../../admin/features/appearance/appearanceUtils';

const STYLE_TAG_ID = 'storefront-custom-css';

/**
 * Applies storefront-only runtime side effects (scoped Custom CSS and dynamic Favicon).
 * Arbitrary client-side JS execution is intentionally blocked for storefront security;
 * analytics tags should be configured via Settings → Website Tracking.
 */
export function StorefrontAppearanceEffects({ theme, customCode }) {
  const enableCss = Boolean(customCode?.enableCss);
  const cssText = customCode?.css || '';
  const faviconUrl = safeAssetSrc(theme?.faviconUrl);

  // Scoped Custom CSS injection
  useEffect(() => {
    let styleEl = document.getElementById(STYLE_TAG_ID);
    const cleaned = enableCss ? sanitizeCustomCss(cssText).trim() : '';

    if (!cleaned) {
      if (styleEl) styleEl.remove();
      return undefined;
    }

    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_TAG_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = cleaned;

    return () => {
      const existing = document.getElementById(STYLE_TAG_ID);
      if (existing) existing.remove();
    };
  }, [enableCss, cssText]);

  // Dynamic favicon when configured
  useEffect(() => {
    if (!faviconUrl) return undefined;
    let link = document.querySelector('link[rel="icon"]');
    const previousHref = link ? link.getAttribute('href') : null;
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = faviconUrl;
    return () => {
      if (previousHref && link) link.href = previousHref;
    };
  }, [faviconUrl]);

  return null;
}

export default StorefrontAppearanceEffects;
