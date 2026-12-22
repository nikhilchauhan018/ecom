export const SUBSCRIBER_STATUS_LABELS = {
  subscribed: 'Subscribed',
  pending: 'Pending',
  unsubscribed: 'Unsubscribed',
  bounced: 'Bounced',
};

export const SUBSCRIBER_SOURCES = [
  { code: 'footer_form', label: 'Footer Form' },
  { code: 'checkout_optin', label: 'Checkout Opt-in' },
  { code: 'welcome_popup', label: 'Welcome Popup' },
  { code: 'manual_import', label: 'Manual / Admin' },
];

export const CAMPAIGN_STATUS_LABELS = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  sent: 'Sent',
};

export const AUDIENCE_SEGMENTS = [
  { code: 'all_active', label: 'All Active Subscribers', description: 'Every confirmed, subscribed email' },
  { code: 'checkout_buyers', label: 'Checkout Buyers', description: 'Subscribers who opted in during checkout' },
  { code: 'vip_tag', label: 'VIP & Repeat Shoppers', description: 'Active subscribers tagged "vip" or "repeat"' },
  { code: 'recent_30d', label: 'New Subscribers (30 days)', description: 'Active subscribers joined in the last 30 days' },
];

export function subscriberStatusLabel(status) {
  return SUBSCRIBER_STATUS_LABELS[status] || 'Subscribed';
}

export function subscriberStatusTone(status) {
  if (status === 'subscribed') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'bounced') return 'danger';
  return 'neutral';
}

export function campaignStatusLabel(status) {
  return CAMPAIGN_STATUS_LABELS[status] || 'Draft';
}

export function campaignStatusTone(status) {
  if (status === 'sent') return 'success';
  if (status === 'scheduled') return 'info';
  return 'neutral';
}

export function getSourceLabel(code) {
  return SUBSCRIBER_SOURCES.find((s) => s.code === code)?.label || 'Footer Form';
}

export function getSegmentLabel(code) {
  return AUDIENCE_SEGMENTS.find((s) => s.code === code)?.label || 'All Active Subscribers';
}

export function normalizeTags(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(',');
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_ ]+/g, '')
      .replace(/\s+/g, '-');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.slice(0, 6);
}

export function countSegmentSubscribers(subscribers, segment, nowMs = Date.now()) {
  const active = subscribers.filter((s) => s.status === 'subscribed');
  if (segment === 'checkout_buyers') {
    return active.filter((s) => s.source === 'checkout_optin').length;
  }
  if (segment === 'vip_tag') {
    return active.filter((s) =>
      (s.tags || []).some((tag) => tag === 'vip' || tag === 'repeat'),
    ).length;
  }
  if (segment === 'recent_30d') {
    const cutoff = nowMs - 30 * 24 * 60 * 60 * 1000;
    return active.filter((s) => new Date(s.subscribedAt).getTime() >= cutoff).length;
  }
  return active.length;
}

export function summarizeNewsletters(subscribers, campaigns = []) {
  let active = 0;
  let pending = 0;
  let unsubscribed = 0;
  let bounced = 0;

  for (const sub of subscribers) {
    if (sub.status === 'subscribed') active += 1;
    else if (sub.status === 'pending') pending += 1;
    else if (sub.status === 'bounced') bounced += 1;
    else unsubscribed += 1;
  }

  const sentCampaigns = campaigns.filter((c) => c.status === 'sent');
  const scheduledCampaigns = campaigns.filter((c) => c.status === 'scheduled');
  let totalDelivered = 0;
  let totalOpened = 0;
  let totalClicked = 0;

  for (const camp of sentCampaigns) {
    totalDelivered += Number(camp.recipientsCount) || 0;
    totalOpened += Number(camp.openedCount) || 0;
    totalClicked += Number(camp.clickedCount) || 0;
  }

  const avgOpenRate =
    totalDelivered > 0 ? Math.round((totalOpened / totalDelivered) * 1000) / 10 : 0;
  const avgClickRate =
    totalDelivered > 0 ? Math.round((totalClicked / totalDelivered) * 1000) / 10 : 0;

  return {
    totalSubscribers: subscribers.length,
    active,
    pending,
    unsubscribed,
    bounced,
    sentCount: sentCampaigns.length,
    scheduledCount: scheduledCampaigns.length,
    avgOpenRate,
    avgClickRate,
  };
}

function escapeCsvCell(value) {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function subscribersToCsv(subscribers) {
  const header = ['Email', 'Name', 'Status', 'Source', 'Tags', 'Subscribed At'];
  const lines = [header.join(',')];
  for (const sub of subscribers) {
    lines.push(
      [
        sub.email,
        sub.name || '',
        subscriberStatusLabel(sub.status),
        getSourceLabel(sub.source),
        (sub.tags || []).join('; '),
        sub.subscribedAt || '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email) {
  return EMAIL_RE.test(String(email || '').trim());
}

export function isSafeStoreUrl(url) {
  const value = String(url || '').trim();
  if (!value) return true;
  if (value.startsWith('/')) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateSubscriberForm(values) {
  const errors = {};
  const email = String(values.email || '').trim();
  if (!email) {
    errors.email = 'Email address is required.';
  } else if (!isValidEmail(email)) {
    errors.email = 'Enter a valid email address.';
  }
  const name = String(values.name || '').trim();
  if (name.length > 80) {
    errors.name = 'Name must be under 80 characters.';
  }
  return errors;
}

export function validateCampaignForm(values) {
  const errors = {};
  const subject = String(values.subject || '').trim();
  const body = String(values.body || '').trim();

  if (!subject) {
    errors.subject = 'Email subject line is required.';
  } else if (subject.length < 4) {
    errors.subject = 'Subject line should be at least 4 characters.';
  } else if (subject.length > 140) {
    errors.subject = 'Keep subject line under 140 characters.';
  }

  if (String(values.previewText || '').trim().length > 180) {
    errors.previewText = 'Preview text should stay under 180 characters.';
  }

  if (!body) {
    errors.body = 'Email content is required.';
  } else if (body.length < 20) {
    errors.body = 'Write at least 20 characters for the email body.';
  }

  if (values.ctaUrl && !isSafeStoreUrl(values.ctaUrl)) {
    errors.ctaUrl = 'Enter a valid storefront path (/shop) or https:// URL.';
  }

  if (values.status === 'scheduled' && !values.scheduledAt) {
    errors.scheduledAt = 'Select a date and time to schedule this campaign.';
  }

  return errors;
}

export function validateNewsletterSettings(values) {
  const errors = {};
  if (!String(values.senderName || '').trim()) {
    errors.senderName = 'Sender name is required.';
  }
  if (!isValidEmail(values.replyToEmail)) {
    errors.replyToEmail = 'Enter a valid reply-to email address.';
  }
  if (!String(values.signupHeading || '').trim()) {
    errors.signupHeading = 'Storefront signup heading is required.';
  }
  return errors;
}

export function formatNewsletterDate(iso, locale = 'en-US', withTime = false) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(
    locale,
    withTime
      ? { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }
      : { month: 'short', day: 'numeric', year: 'numeric' },
  ).format(date);
}
