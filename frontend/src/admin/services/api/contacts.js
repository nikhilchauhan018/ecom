import { contactSettingsMock, contactsMock } from '../../data/contacts.mock';
import {
  CONTACT_PRIORITY_LABELS,
  CONTACT_STATUS_LABELS,
  CONTACT_TOPIC_LABELS,
  summarizeContacts,
  validateContactSettings,
  validateReplyText,
} from '../../features/contacts/contactUtils';

const delay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 120));

const cloneContact = (item) => ({
  ...item,
  replies: item.replies.map((entry) => ({ ...entry })),
  notes: item.notes.map((entry) => ({ ...entry })),
});

function sortValue(item, field) {
  if (field === 'name') return item.name.toLowerCase();
  if (field === 'subject') return item.subject.toLowerCase();
  if (field === 'topic') return item.topic;
  if (field === 'priority') return item.priority === 'high' ? 3 : item.priority === 'normal' ? 2 : 1;
  if (field === 'status') return item.status;
  return item.createdAt;
}

export async function listContacts({
  page = 1,
  pageSize = 10,
  search = '',
  status = '',
  topic = '',
  priority = '',
  sort = 'createdAt',
  order = 'desc',
} = {}) {
  const query = String(search).trim().toLowerCase();

  const filtered = contactsMock.filter((item) => {
    const searchable = `${item.id} ${item.name} ${item.email} ${item.phone} ${item.subject} ${item.orderNumber} ${item.message}`.toLowerCase();
    return (
      (!query || searchable.includes(query))
      && (!status || item.status === status)
      && (!topic || item.topic === topic)
      && (!priority || item.priority === priority)
    );
  });

  const sorted = [...filtered].sort((left, right) => {
    const a = sortValue(left, sort);
    const b = sortValue(right, sort);
    const cmp = a < b ? -1 : a > b ? 1 : 0;
    return order === 'asc' ? cmp : -cmp;
  });

  const safeSize = Math.max(1, Number(pageSize) || 10);
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (safePage - 1) * safeSize;
  const data = sorted.slice(start, start + safeSize).map(cloneContact);

  return delay({
    data,
    meta: { page: safePage, pageSize: safeSize, total, totalPages },
    summary: summarizeContacts(contactsMock),
  });
}

export async function getUnreadContactCount() {
  const unreadContactsCount = contactsMock.filter((item) => item.status === 'unread').length;
  return delay({ unreadContactsCount });
}

export async function getContact(id) {
  const found = contactsMock.find((item) => item.id === String(id));
  if (!found) return delay(null);
  if (found.status === 'unread') {
    found.status = 'read';
    found.updatedAt = new Date().toISOString();
  }
  return delay(cloneContact(found));
}

export async function updateContact(id, patch) {
  const target = contactsMock.find((item) => item.id === String(id));
  if (!target) throw new Error('Message not found.');

  if (patch.status && CONTACT_STATUS_LABELS[patch.status]) target.status = patch.status;
  if (patch.priority && CONTACT_PRIORITY_LABELS[patch.priority]) target.priority = patch.priority;
  if (patch.topic && CONTACT_TOPIC_LABELS[patch.topic]) target.topic = patch.topic;
  target.updatedAt = new Date().toISOString();

  return delay(cloneContact(target));
}

export async function replyToContact(id, { message, markResolved = false }) {
  const validationError = validateReplyText(message);
  if (validationError) throw new Error(validationError);

  const target = contactsMock.find((item) => item.id === String(id));
  if (!target) throw new Error('Message not found.');

  const now = new Date().toISOString();
  target.replies.push({
    id: `rep-${Date.now().toString().slice(-5)}`,
    message: String(message).trim(),
    by: 'Owner',
    at: now,
  });
  target.status = markResolved ? 'resolved' : 'replied';
  target.updatedAt = now;

  return delay(cloneContact(target));
}

export async function addContactNote(id, { text }) {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('Note text cannot be empty.');

  const target = contactsMock.find((item) => item.id === String(id));
  if (!target) throw new Error('Message not found.');

  const now = new Date().toISOString();
  target.notes.unshift({
    id: `cn-${Date.now().toString().slice(-5)}`,
    text: trimmed,
    by: 'Owner',
    at: now,
  });
  target.updatedAt = now;

  return delay(cloneContact(target));
}

export async function deleteContact(id) {
  const index = contactsMock.findIndex((item) => item.id === String(id));
  if (index < 0) return delay({ deleted: false });
  contactsMock.splice(index, 1);
  return delay({ deleted: true });
}

export async function bulkUpdateContactStatus(ids, status) {
  if (!CONTACT_STATUS_LABELS[status]) throw new Error('Invalid status.');
  const now = new Date().toISOString();
  const updated = [];
  ids.forEach((id) => {
    const target = contactsMock.find((item) => item.id === String(id));
    if (!target) return;
    target.status = status;
    target.updatedAt = now;
    updated.push(target.id);
  });
  return delay({ updated });
}

export async function bulkDeleteContacts(ids) {
  const idSet = new Set(ids.map(String));
  const deleted = [];
  for (let i = contactsMock.length - 1; i >= 0; i -= 1) {
    if (idSet.has(contactsMock[i].id)) {
      deleted.push(contactsMock[i].id);
      contactsMock.splice(i, 1);
    }
  }
  return delay({ deleted });
}

export async function getContactSettings() {
  return delay({ ...contactSettingsMock });
}

export async function updateContactSettings(patch) {
  const merged = { ...contactSettingsMock, ...patch };
  const validationError = validateContactSettings(merged);
  if (validationError) throw new Error(validationError);

  Object.assign(contactSettingsMock, {
    supportEmail: String(merged.supportEmail).trim(),
    phone: String(merged.phone).trim(),
    whatsapp: String(merged.whatsapp || '').trim(),
    businessHours: String(merged.businessHours || '').trim(),
    responseSla: String(merged.responseSla || '').trim(),
    address: String(merged.address || '').trim(),
    autoReplyEnabled: Boolean(merged.autoReplyEnabled),
    autoReplyMessage: String(merged.autoReplyMessage || '').trim(),
    updatedAt: new Date().toISOString(),
  });

  return delay({ ...contactSettingsMock });
}

export async function submitContactInquiry({
  name,
  email,
  phone = '',
  topic = 'general',
  orderNumber = '',
  subject,
  message,
} = {}) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanSubject = String(subject || '').trim();
  const cleanMessage = String(message || '').trim();

  if (cleanName.length < 2) throw new Error('Please enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanSubject.length < 3) throw new Error('Please enter a short subject.');
  if (cleanMessage.length < 8) throw new Error('Please write at least a brief message (8+ characters).');

  const safeTopic = CONTACT_TOPIC_LABELS[topic] ? topic : 'general';
  const now = new Date().toISOString();
  const created = {
    id: `msg-${Date.now().toString().slice(-5)}`,
    name: cleanName.slice(0, 100),
    email: cleanEmail.slice(0, 140),
    phone: String(phone || '').trim().slice(0, 30),
    topic: safeTopic,
    orderNumber: String(orderNumber || '').trim().slice(0, 40),
    subject: cleanSubject.slice(0, 160),
    message: cleanMessage.slice(0, 2000),
    priority: safeTopic === 'order' || safeTopic === 'return' ? 'high' : 'normal',
    status: 'unread',
    replies: [],
    notes: [],
    createdAt: now,
    updatedAt: now,
  };

  contactsMock.unshift(created);
  return delay({
    contact: cloneContact(created),
    autoReply: contactSettingsMock.autoReplyEnabled ? contactSettingsMock.autoReplyMessage : '',
    responseSla: contactSettingsMock.responseSla || '',
  });
}

