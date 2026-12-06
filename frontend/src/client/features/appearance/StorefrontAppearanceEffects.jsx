import { useEffect } from 'react';
import {
  safeAssetSrc,
  sanitizeCustomCss,
} from '../../../admin/features/appearance/appearanceUtils';

const STYLE_TAG_ID = 'storefront-custom-css';

/**
 * Applies storefront-only runtime side effects (Custom CSS, Favicon, opt-in Custom JS).
 * Automatically cleans up styles when navigating away from the Storefront to Admin Ops.
 */
export function StorefrontAppearanceEffects({ theme, customCode }) {
  const enableCss = Boolean(customCode?.enableCss);
  const cssText = customCode?.css || '';
  const enableJs = Boolean(customCode?.enableJs);
  const jsText = customCode?.footerJs || '';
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

  // Opt-in Storefront Custom JS runner (strictly guarded)
  useEffect(() => {
    if (!enableJs || !jsText.trim()) return undefined;
    try {
      const runner = new Function(jsText);
      runner();
    } catch {
      // Safeguard: never let custom script errors break the storefront
    }
    return undefined;
  }, [enableJs, jsText]);

  return null;
}

export default StorefrontAppearanceEffects;
