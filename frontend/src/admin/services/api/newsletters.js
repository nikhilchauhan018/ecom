import { buildQueryString, ecommerceRequest } from './ecommerceClient';
import { normalizeTags } from '../../features/newsletters/newsletterUtils';

const ADMIN_NEWSLETTERS_PREFIX = '/api/admin/newsletters';
const PUBLIC_NEWSLETTERS_PREFIX = '/api/newsletters';

const newslettersRequest = (path, options = {}) =>
  ecommerceRequest(path, { ...options, prefix: ADMIN_NEWSLETTERS_PREFIX });

export async function listSubscribers({
  search = '',
  status = '',
  source = '',
  sort = 'subscribedAt',
  dir = 'desc',
  page = 1,
  perPage = 10,
} = {}) {
  const qs = buildQueryString({
    search,
    status,
    source,
    sort,
    dir,
    page,
    perPage,
  });
  return newslettersRequest(`/subscribers${qs}`);
}

export async function createSubscriber(payload) {
  return newslettersRequest('/subscribers', {
    method: 'POST',
    body: {
      email: String(payload.email || '').trim().toLowerCase(),
      name: String(payload.name || '').trim(),
      status: payload.status || 'subscribed',
      source: payload.source || 'manual_import',
      tags: normalizeTags(payload.tags),
    },
  });
}

export async function updateSubscriber(id, payload) {
  return newslettersRequest(`/subscribers/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: {
      email: String(payload.email || '').trim().toLowerCase(),
      name: String(payload.name || '').trim(),
      status: payload.status || 'subscribed',
      source: payload.source || 'manual_import',
      tags: normalizeTags(payload.tags),
    },
  });
}

export async function toggleSubscriberStatus(id) {
  return newslettersRequest(`/subscribers/${encodeURIComponent(String(id))}/toggle`, {
    method: 'POST',
  });
}

export async function deleteSubscriber(id) {
  return newslettersRequest(`/subscribers/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}

export async function bulkUpdateSubscriberStatus(ids, status) {
  return newslettersRequest('/subscribers/bulk-status', {
    method: 'POST',
    body: {
      ids: Array.isArray(ids) ? ids.map(String) : [],
      status,
    },
  });
}

export async function bulkDeleteSubscribers(ids) {
  return newslettersRequest('/subscribers/bulk-delete', {
    method: 'POST',
    body: {
      ids: Array.isArray(ids) ? ids.map(String) : [],
    },
  });
}

export async function listCampaigns({ search = '', status = '' } = {}) {
  const qs = buildQueryString({ search, status });
  return newslettersRequest(`/campaigns${qs}`);
}

export async function getCampaignFormContext({ id = '' } = {}) {
  const qs = buildQueryString({ id });
  return newslettersRequest(`/campaigns/context${qs}`);
}

export async function createCampaign(payload) {
  return newslettersRequest('/campaigns', {
    method: 'POST',
    body: {
      subject: String(payload.subject || '').trim(),
      previewText: String(payload.previewText || '').trim(),
      segment: payload.segment || 'all_active',
      body: String(payload.body || '').trim(),
      ctaLabel: String(payload.ctaLabel || '').trim(),
      ctaUrl: String(payload.ctaUrl || '').trim(),
      couponCode: String(payload.couponCode || '').trim().toUpperCase(),
      status: payload.status || 'draft',
      scheduledAt: payload.status === 'scheduled' ? String(payload.scheduledAt || '').trim() : '',
    },
  });
}

export async function updateCampaign(id, payload) {
  return newslettersRequest(`/campaigns/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: {
      subject: String(payload.subject || '').trim(),
      previewText: String(payload.previewText || '').trim(),
      segment: payload.segment || 'all_active',
      body: String(payload.body || '').trim(),
      ctaLabel: String(payload.ctaLabel || '').trim(),
      ctaUrl: String(payload.ctaUrl || '').trim(),
      couponCode: String(payload.couponCode || '').trim().toUpperCase(),
      status: payload.status || 'draft',
      scheduledAt: payload.status === 'scheduled' ? String(payload.scheduledAt || '').trim() : '',
    },
  });
}

export async function sendCampaignNow(id) {
  return newslettersRequest(`/campaigns/${encodeURIComponent(String(id))}/send`, {
    method: 'POST',
  });
}

export async function duplicateCampaign(id) {
  return newslettersRequest(`/campaigns/${encodeURIComponent(String(id))}/duplicate`, {
    method: 'POST',
  });
}

export async function deleteCampaign(id) {
  return newslettersRequest(`/campaigns/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}

export async function getNewsletterSettings() {
  return newslettersRequest('/settings');
}

export async function updateNewsletterSettings(payload) {
  return newslettersRequest('/settings', {
    method: 'PATCH',
    body: {
      senderName: String(payload.senderName || '').trim(),
      replyToEmail: String(payload.replyToEmail || '').trim(),
      signupHeading: String(payload.signupHeading || '').trim(),
      signupSubtitle: String(payload.signupSubtitle || '').trim(),
      welcomeDiscountCode: String(payload.welcomeDiscountCode || '').trim().toUpperCase(),
      doubleOptIn: Boolean(payload.doubleOptIn),
      sendWelcomeEmail: Boolean(payload.sendWelcomeEmail),
      checkoutOptInDefault: Boolean(payload.checkoutOptInDefault),
      footerAddress: String(payload.footerAddress || '').trim(),
    },
  });
}

export async function getPublicNewsletterConfig() {
  return ecommerceRequest('/config', {
    auth: false,
    prefix: PUBLIC_NEWSLETTERS_PREFIX,
  });
}

export async function subscribeStorefrontNewsletter({
  email,
  name = '',
  source = 'footer_form',
  website = '',
} = {}) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  return ecommerceRequest('/subscribe', {
    method: 'POST',
    auth: false,
    prefix: PUBLIC_NEWSLETTERS_PREFIX,
    body: {
      email: cleanEmail,
      name: String(name || '').trim().slice(0, 80),
      source: String(source || 'footer_form'),
      website: String(website || ''),
    },
  });
}

export async function unsubscribeStorefrontNewsletter({ email } = {}) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  return ecommerceRequest('/unsubscribe', {
    method: 'POST',
    auth: false,
    prefix: PUBLIC_NEWSLETTERS_PREFIX,
    body: { email: cleanEmail },
  });
}
