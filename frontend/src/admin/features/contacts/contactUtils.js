export const CONTACT_STATUS_LABELS = {
  unread: 'Unread',
  read: 'Read',
  replied: 'Replied',
  resolved: 'Resolved',
  spam: 'Spam',
};

export const CONTACT_TOPIC_LABELS = {
  order_issue: 'Order & Delivery',
  return_refund: 'Return & Refund',
  product_query: 'Product & Sizing',
  payment_billing: 'Payment & Billing',
  bulk_wholesale: 'Bulk / Wholesale',
  general: 'General Inquiry',
};

export const CONTACT_PRIORITY_LABELS = {
  high: 'High',
  normal: 'Normal',
  low: 'Low',
};

export const QUICK_REPLY_TEMPLATES = [
  {
    label: 'Order update',
    text: 'Hi! Thank you for reaching out. We have checked your order and our dispatch team has prioritized your shipment. You will receive updated tracking details shortly.',
  },
  {
    label: 'Return & refund',
    text: 'Hi! We are happy to help with your return/refund request. Please keep the original tags intact—our courier partner will schedule pickup within 24–48 hours.',
  },
  {
    label: 'Sizing & product help',
    text: 'Hi! Thanks for your interest in our collection. Our garments follow standard true-to-size measurements; if you are between sizes, we recommend sizing up for a relaxed fit.',
  },
  {
    label: 'Payment confirmation',
    text: 'Hi! We have verified your payment status with our gateway team. If any amount was debited for a failed attempt, it automatically reverses within 3–5 business days.',
  },
];

const STATUS_TONES = {
  unread: 'wait',
  read: 'wait',
  replied: 'ok',
  resolved: 'ok',
  spam: 'bad',
};

const PRIORITY_TONES = {
  high: 'bad',
  normal: 'wait',
  low: 'ok',
};

export function contactStatusLabel(status) {
  return CONTACT_STATUS_LABELS[status] ?? status;
}

export function contactStatusTone(status) {
  return STATUS_TONES[status] ?? 'wait';
}

export function contactTopicLabel(topic) {
  return CONTACT_TOPIC_LABELS[topic] ?? topic;
}

export function contactPriorityLabel(priority) {
  return CONTACT_PRIORITY_LABELS[priority] ?? priority;
}

export function contactPriorityTone(priority) {
  return PRIORITY_TONES[priority] ?? 'wait';
}

export function summarizeContacts(contacts = []) {
  return contacts.reduce((acc, item) => {
    acc.total += 1;
    if (item.status === 'unread') acc.unread += 1;
    else if (item.status === 'read') acc.read += 1;
    else if (item.status === 'replied') acc.replied += 1;
    else if (item.status === 'resolved') acc.resolved += 1;
    else if (item.status === 'spam') acc.spam += 1;

    if (item.priority === 'high' && item.status !== 'resolved' && item.status !== 'spam') {
      acc.highPriorityOpen += 1;
    }
    return acc;
  }, {
    total: 0,
    unread: 0,
    read: 0,
    replied: 0,
    resolved: 0,
    spam: 0,
    highPriorityOpen: 0,
  });
}

export function formatContactDate(value, locale = 'en-IN') {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatContactDateTime(value, locale = 'en-IN') {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function validateReplyText(text) {
  if (!String(text || '').trim()) return 'Enter a reply message before sending.';
  return '';
}

export function validateContactSettings(settings) {
  const email = String(settings.supportEmail || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Enter a valid support email address.';
  }
  if (!String(settings.phone || '').trim()) {
    return 'Support phone number is required.';
  }
  return '';
}

export function escapeContactCsvCell(value) {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
