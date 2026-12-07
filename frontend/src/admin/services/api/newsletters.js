import {
  initialCampaigns,
  initialNewsletterSettings,
  initialSubscribers,
} from '../../data/newsletters.mock';
import {
  countSegmentSubscribers,
  normalizeTags,
  summarizeNewsletters,
} from '../../features/newsletters/newsletterUtils';

const delay = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

let subscriberStore = initialSubscribers.map((s) => ({ ...s, tags: [...s.tags] }));
let campaignStore = initialCampaigns.map((c) => ({ ...c }));
let settingsStore = { ...initialNewsletterSettings };
let nextSubNum = 215;
let nextCampNum = 305;

const cloneSub = (s) => ({ ...s, tags: [...s.tags] });
const cloneCamp = (c) => ({ ...c });

export async function listSubscribers({
  search = '',
  status = '',
  source = '',
  sort = 'subscribedAt',
  dir = 'desc',
  page = 1,
  perPage = 10,
} = {}) {
  await delay(110);
  const q = search.trim().toLowerCase();

  let rows = subscriberStore.map(cloneSub);
  if (status) rows = rows.filter((s) => s.status === status);
  if (source) rows = rows.filter((s) => s.source === source);
  if (q) {
    rows = rows.filter(
      (s) =>
        s.email.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.tags.some((t) => t.includes(q)),
    );
  }

  const mult = dir === 'asc' ? 1 : -1;
  rows.sort((a, b) => {
    if (sort === 'email') return a.email.localeCompare(b.email) * mult;
    if (sort === 'name') return (a.name || '').localeCompare(b.name || '') * mult;
    if (sort === 'status') return a.status.localeCompare(b.status) * mult;
    return (new Date(a.subscribedAt) - new Date(b.subscribedAt)) * mult;
  });

  const total = rows.length;
  const safePerPage = Math.max(1, Number(perPage) || 10);
  const totalPages = Math.max(1, Math.ceil(total / safePerPage));
  const currentPage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (currentPage - 1) * safePerPage;

  return {
    data: rows.slice(start, start + safePerPage),
    filteredAll: rows,
    summary: summarizeNewsletters(subscriberStore, campaignStore),
    meta: {
      page: currentPage,
      perPage: safePerPage,
      total,
      totalPages,
    },
  };
}

export async function createSubscriber(payload) {
  await delay(140);
  const email = String(payload.email || '').trim().toLowerCase();
  if (subscriberStore.some((s) => s.email.toLowerCase() === email)) {
    throw new Error(`"${email}" is already on the subscriber list.`);
  }
  const created = {
    id: `sub-${nextSubNum++}`,
    email,
    name: String(payload.name || '').trim(),
    status: payload.status || 'subscribed',
    source: payload.source || 'manual_import',
    tags: normalizeTags(payload.tags),
    subscribedAt: new Date().toISOString(),
  };
  subscriberStore = [created, ...subscriberStore];
  return cloneSub(created);
}

export async function updateSubscriber(id, payload) {
  await delay(140);
  const idx = subscriberStore.findIndex((s) => s.id === id);
  if (idx === -1) throw new Error('Subscriber not found.');
  const email = String(payload.email || '').trim().toLowerCase();
  if (subscriberStore.some((s) => s.id !== id && s.email.toLowerCase() === email)) {
    throw new Error(`Another subscriber already uses "${email}".`);
  }
  const updated = {
    ...subscriberStore[idx],
    email,
    name: String(payload.name || '').trim(),
    status: payload.status || subscriberStore[idx].status,
    source: payload.source || subscriberStore[idx].source,
    tags: normalizeTags(payload.tags),
  };
  subscriberStore = subscriberStore.map((s, i) => (i === idx ? updated : s));
  return cloneSub(updated);
}

export async function toggleSubscriberStatus(id) {
  await delay(100);
  const existing = subscriberStore.find((s) => s.id === id);
  if (!existing) throw new Error('Subscriber not found.');
  const nextStatus = existing.status === 'subscribed' ? 'unsubscribed' : 'subscribed';
  const updated = { ...existing, status: nextStatus };
  subscriberStore = subscriberStore.map((s) => (s.id === id ? updated : s));
  return cloneSub(updated);
}

export async function deleteSubscriber(id) {
  await delay(120);
  if (!subscriberStore.some((s) => s.id === id)) throw new Error('Subscriber not found.');
  subscriberStore = subscriberStore.filter((s) => s.id !== id);
  return { deleted: id };
}

export async function bulkUpdateSubscriberStatus(ids, status) {
  await delay(140);
  const idSet = new Set(ids);
  let updatedCount = 0;
  subscriberStore = subscriberStore.map((s) => {
    if (!idSet.has(s.id)) return s;
    updatedCount += 1;
    return { ...s, status };
  });
  return { updatedCount, status };
}

export async function bulkDeleteSubscribers(ids) {
  await delay(140);
  const idSet = new Set(ids);
  const before = subscriberStore.length;
  subscriberStore = subscriberStore.filter((s) => !idSet.has(s.id));
  return { deletedCount: before - subscriberStore.length };
}

export async function listCampaigns({ search = '', status = '' } = {}) {
  await delay(110);
  const q = search.trim().toLowerCase();
  let rows = campaignStore
    .slice()
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    .map(cloneCamp);

  if (status) rows = rows.filter((c) => c.status === status);
  if (q) {
    rows = rows.filter(
      (c) =>
        c.subject.toLowerCase().includes(q) ||
        c.previewText.toLowerCase().includes(q) ||
        (c.couponCode || '').toLowerCase().includes(q),
    );
  }

  return {
    data: rows,
    subscribers: subscriberStore.map(cloneSub),
    settings: { ...settingsStore },
  };
}

export async function getCampaignFormContext({ id = '' } = {}) {
  await delay(100);
  let campaign = null;
  if (id) {
    const found = campaignStore.find((c) => c.id === id);
    if (!found) throw new Error('Campaign not found.');
    campaign = cloneCamp(found);
  }
  return {
    campaign,
    subscribers: subscriberStore.map(cloneSub),
    settings: { ...settingsStore },
  };
}

export async function createCampaign(payload) {
  await delay(150);
  const now = new Date().toISOString();
  const isSendingNow = payload.status === 'sent';
  const audienceSize = countSegmentSubscribers(subscriberStore, payload.segment);
  const created = {
    id: `camp-${nextCampNum++}`,
    subject: String(payload.subject || '').trim(),
    previewText: String(payload.previewText || '').trim(),
    segment: payload.segment || 'all_active',
    body: String(payload.body || '').trim(),
    ctaLabel: String(payload.ctaLabel || '').trim(),
    ctaUrl: String(payload.ctaUrl || '').trim(),
    couponCode: String(payload.couponCode || '').trim().toUpperCase(),
    status: payload.status || 'draft',
    recipientsCount: isSendingNow ? audienceSize : 0,
    openedCount: 0,
    clickedCount: 0,
    sentAt: isSendingNow ? now : '',
    scheduledAt: payload.status === 'scheduled' ? payload.scheduledAt || '' : '',
    updatedAt: now,
  };
  campaignStore = [created, ...campaignStore];
  return cloneCamp(created);
}

export async function updateCampaign(id, payload) {
  await delay(150);
  const idx = campaignStore.findIndex((c) => c.id === id);
  if (idx === -1) throw new Error('Campaign not found.');
  const existing = campaignStore[idx];
  const now = new Date().toISOString();
  const isSendingNow = payload.status === 'sent' && existing.status !== 'sent';
  const audienceSize = countSegmentSubscribers(subscriberStore, payload.segment);
  const updated = {
    ...existing,
    subject: String(payload.subject || '').trim(),
    previewText: String(payload.previewText || '').trim(),
    segment: payload.segment || existing.segment,
    body: String(payload.body || '').trim(),
    ctaLabel: String(payload.ctaLabel || '').trim(),
    ctaUrl: String(payload.ctaUrl || '').trim(),
    couponCode: String(payload.couponCode || '').trim().toUpperCase(),
    status: payload.status || existing.status,
    recipientsCount: isSendingNow ? audienceSize : existing.recipientsCount,
    sentAt: isSendingNow ? now : existing.sentAt,
    scheduledAt: payload.status === 'scheduled' ? payload.scheduledAt || '' : '',
    updatedAt: now,
  };
  campaignStore = campaignStore.map((c, i) => (i === idx ? updated : c));
  return cloneCamp(updated);
}

export async function sendCampaignNow(id) {
  await delay(160);
  const existing = campaignStore.find((c) => c.id === id);
  if (!existing) throw new Error('Campaign not found.');
  if (existing.status === 'sent') throw new Error('This campaign has already been sent.');
  const now = new Date().toISOString();
  const recipientsCount = countSegmentSubscribers(subscriberStore, existing.segment);
  const updated = {
    ...existing,
    status: 'sent',
    recipientsCount,
    sentAt: now,
    scheduledAt: '',
    updatedAt: now,
  };
  campaignStore = campaignStore.map((c) => (c.id === id ? updated : c));
  return cloneCamp(updated);
}

export async function duplicateCampaign(id) {
  await delay(120);
  const existing = campaignStore.find((c) => c.id === id);
  if (!existing) throw new Error('Campaign not found.');
  const copy = {
    ...existing,
    id: `camp-${nextCampNum++}`,
    subject: `${existing.subject} (Copy)`,
    status: 'draft',
    recipientsCount: 0,
    openedCount: 0,
    clickedCount: 0,
    sentAt: '',
    scheduledAt: '',
    updatedAt: new Date().toISOString(),
  };
  campaignStore = [copy, ...campaignStore];
  return cloneCamp(copy);
}

export async function deleteCampaign(id) {
  await delay(120);
  if (!campaignStore.some((c) => c.id === id)) throw new Error('Campaign not found.');
  campaignStore = campaignStore.filter((c) => c.id !== id);
  return { deleted: id };
}

export async function getNewsletterSettings() {
  await delay(100);
  return { ...settingsStore };
}

export async function updateNewsletterSettings(payload) {
  await delay(140);
  settingsStore = {
    ...settingsStore,
    senderName: String(payload.senderName || '').trim(),
    replyToEmail: String(payload.replyToEmail || '').trim(),
    signupHeading: String(payload.signupHeading || '').trim(),
    signupSubtitle: String(payload.signupSubtitle || '').trim(),
    welcomeDiscountCode: String(payload.welcomeDiscountCode || '').trim().toUpperCase(),
    doubleOptIn: Boolean(payload.doubleOptIn),
    sendWelcomeEmail: Boolean(payload.sendWelcomeEmail),
    checkoutOptInDefault: Boolean(payload.checkoutOptInDefault),
    footerAddress: String(payload.footerAddress || '').trim(),
  };
  return { ...settingsStore };
}

export async function subscribeStorefrontNewsletter({
  email,
  name = '',
  source = 'footer_form',
} = {}) {
  await delay(130);
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  const existing = subscriberStore.find((s) => s.email.toLowerCase() === cleanEmail);
  if (existing) {
    if (existing.status !== 'subscribed') {
      existing.status = 'subscribed';
      existing.subscribedAt = new Date().toISOString();
    }
    return {
      subscribed: true,
      alreadySubscribed: true,
      subscriber: cloneSub(existing),
      welcomeDiscountCode: settingsStore.welcomeDiscountCode || '',
    };
  }

  const created = {
    id: `sub-${nextSubNum++}`,
    email: cleanEmail,
    name: String(name || '').trim().slice(0, 100),
    status: 'subscribed',
    source: String(source || 'footer_form'),
    tags: ['storefront'],
    subscribedAt: new Date().toISOString(),
  };
  subscriberStore = [created, ...subscriberStore];
  return {
    subscribed: true,
    alreadySubscribed: false,
    subscriber: cloneSub(created),
    welcomeDiscountCode: settingsStore.welcomeDiscountCode || '',
  };
}

