import { useEffect, useState } from 'react';
import { buildLiveStoreSettings } from '../services/settings';
import { deriveBrandTokens } from '../utils/color';
import { subscribeStoreSettings } from '../../admin/services/api/settings';

function applyBrandTokens(brandColor) {
  const tokens = deriveBrandTokens(brandColor);
  const root = document.documentElement;
  root.style.setProperty('--brand', tokens.brand);
  root.style.setProperty('--brand-contrast', tokens.brandContrast);
  root.style.setProperty('--brand-tint', tokens.brandTint);
  root.style.setProperty('--brand-hover', tokens.brandHover);
}

/**
 * Accesses live store settings (including Admin Settings overrides)
 * and synchronizes dynamic brand tokens into CSS variables.
 * @returns {import('../types/settings').Settings}
 */
export function useSettings() {
  const [settings, setSettings] = useState(() => buildLiveStoreSettings());

  useEffect(() => {
    applyBrandTokens(settings.brandColor);
  }, [settings.brandColor]);

  useEffect(() => {
    return subscribeStoreSettings(() => {
      setSettings(buildLiveStoreSettings());
    });
  }, []);

  return settings;
}

export default useSettings;
