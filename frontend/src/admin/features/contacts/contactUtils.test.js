import assert from 'node:assert/strict';
import test from 'node:test';
import {
  contactPriorityLabel,
  contactStatusLabel,
  contactStatusTone,
  contactTopicLabel,
  summarizeContacts,
  validateContactSettings,
  validateReplyText,
} from './contactUtils.js';

test('contact status, topic, and priority labels map cleanly', () => {
  assert.equal(contactStatusLabel('unread'), 'Unread');
  assert.equal(contactStatusTone('unread'), 'wait');
  assert.equal(contactStatusTone('resolved'), 'ok');
  assert.equal(contactStatusTone('spam'), 'bad');
  assert.equal(contactTopicLabel('return_refund'), 'Return & Refund');
  assert.equal(contactPriorityLabel('high'), 'High');
});

test('summarizeContacts counts unread, resolved, and open high-priority tickets', () => {
  const summary = summarizeContacts([
    { status: 'unread', priority: 'high' },
    { status: 'read', priority: 'high' },
    { status: 'replied', priority: 'normal' },
    { status: 'resolved', priority: 'high' },
    { status: 'spam', priority: 'high' },
  ]);

  assert.equal(summary.total, 5);
  assert.equal(summary.unread, 1);
  assert.equal(summary.read, 1);
  assert.equal(summary.replied, 1);
  assert.equal(summary.resolved, 1);
  assert.equal(summary.spam, 1);
  assert.equal(summary.highPriorityOpen, 2);
});

test('reply and contact settings validation reject invalid inputs', () => {
  assert.equal(validateReplyText('   '), 'Enter a reply message before sending.');
  assert.equal(validateReplyText('We have updated your shipment.'), '');

  assert.equal(
    validateContactSettings({ supportEmail: 'bad-email', phone: '+91 98765 00000' }),
    'Enter a valid support email address.',
  );
  assert.equal(
    validateContactSettings({ supportEmail: 'support@store.com', phone: '' }),
    'Support phone number is required.',
  );
  assert.equal(
    validateContactSettings({ supportEmail: 'support@store.com', phone: '+91 98765 00000' }),
    '',
  );
});
