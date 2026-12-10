import { buildQueryString, ecommerceRequest } from './ecommerceClient';
import {
  CONTACT_STATUS_LABELS,
  validateContactSettings,
  validateReplyText,
} from '../../features/contacts/contactUtils';

const ADMIN_CONTACTS_PREFIX = '/api/admin/contacts';
const PUBLIC_CONTACT_PREFIX = '/api/contact';

const contactsRequest = (path, options = {}) =>
  ecommerceRequest(path, { ...options, prefix: ADMIN_CONTACTS_PREFIX });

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
  const qs = buildQueryString({
    page,
    pageSize,
    search,
    status,
    topic,
    priority,
    sort,
    order,
  });
  return contactsRequest(`/${qs}`);
}

export async function getUnreadContactCount() {
  return contactsRequest('/unread-count');
}

export async function getContact(id) {
  return contactsRequest(`/${encodeURIComponent(String(id))}`, {
    allowNotFoundNull: true,
  });
}

export async function updateContact(id, patch) {
  return contactsRequest(`/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: patch,
  });
}

export async function replyToContact(id, { message, markResolved = false }) {
  const validationError = validateReplyText(message);
  if (validationError) throw new Error(validationError);

  return contactsRequest(`/${encodeURIComponent(String(id))}/reply`, {
    method: 'POST',
    body: {
      message: String(message).trim(),
      markResolved: Boolean(markResolved),
    },
  });
}

export async function addContactNote(id, { text }) {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('Note text cannot be empty.');

  return contactsRequest(`/${encodeURIComponent(String(id))}/notes`, {
    method: 'POST',
    body: { text: trimmed },
  });
}

export async function deleteContact(id) {
  return contactsRequest(`/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}

export async function bulkUpdateContactStatus(ids, status) {
  if (!CONTACT_STATUS_LABELS[status]) throw new Error('Invalid status.');
  return contactsRequest('/bulk-status', {
    method: 'POST',
    body: { ids, status },
  });
}

export async function bulkDeleteContacts(ids) {
  return contactsRequest('/bulk-delete', {
    method: 'POST',
    body: { ids },
  });
}

export async function getContactSettings() {
  return contactsRequest('/settings');
}

export async function updateContactSettings(patch) {
  const validationError = validateContactSettings(patch || {});
  if (validationError) throw new Error(validationError);

  return contactsRequest('/settings', {
    method: 'PATCH',
    body: {
      supportEmail: String(patch.supportEmail || '').trim(),
      phone: String(patch.phone || '').trim(),
      whatsapp: String(patch.whatsapp || '').trim(),
      businessHours: String(patch.businessHours || '').trim(),
      responseSla: String(patch.responseSla || '').trim(),
      address: String(patch.address || '').trim(),
      autoReplyEnabled: Boolean(patch.autoReplyEnabled),
      autoReplyMessage: String(patch.autoReplyMessage || '').trim(),
    },
  });
}

export async function getPublicContactSettings() {
  return ecommerceRequest('/settings', {
    auth: false,
    prefix: PUBLIC_CONTACT_PREFIX,
  });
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
  if (cleanMessage.length < 8) {
    throw new Error('Please write at least a brief message (8+ characters).');
  }

  return ecommerceRequest('/messages', {
    method: 'POST',
    auth: false,
    prefix: PUBLIC_CONTACT_PREFIX,
    body: {
      name: cleanName.slice(0, 100),
      email: cleanEmail.slice(0, 140),
      phone: String(phone || '').trim().slice(0, 32),
      topic: String(topic || 'general').trim(),
      orderNumber: String(orderNumber || '').trim().slice(0, 40),
      subject: cleanSubject.slice(0, 160),
      message: cleanMessage.slice(0, 2000),
    },
  });
}
