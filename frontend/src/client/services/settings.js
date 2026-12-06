import { mockSettings } from '../data/settings.mock';
import { getStoreSettingsSnapshot } from '../../admin/services/api/settings';

export function buildLiveStoreSettings() {
  const admin = getStoreSettingsSnapshot();
  return {
    ...mockSettings,
    storeName: admin.general?.storeName || mockSettings.storeName,
    currency: admin.currencies?.code || mockSettings.currency,
    locale: admin.currencies?.locale || mockSettings.locale,
    supportPhone: admin['store-info']?.supportPhone || mockSettings.supportPhone,
    seo: {
      ...mockSettings.seo,
      title: admin.general?.seoTitle || mockSettings.seo.title,
      description: admin.general?.seoDescription || mockSettings.seo.description,
    },
  };
}

/**
 * Retrieves white-label store settings merged with live Admin Settings overrides.
 * @returns {Promise<import('../types/settings').Settings>}
 */
export async function getSettings() {
  return Promise.resolve(buildLiveStoreSettings());
}
