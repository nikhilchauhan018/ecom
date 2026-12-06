import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SETTING_ITEMS,
  findSettingMeta,
  renderEmailTemplateText,
  validateSettingSection,
  validateStaffMember,
} from './settingsUtils.js';

test('settings directory contains clean single-vendor sections with no Marketplace duplicate', () => {
  assert.ok(ALL_SETTING_ITEMS.length >= 16);
  assert.equal(findSettingMeta('marketplace'), null);
  assert.equal(findSettingMeta('currencies')?.title, 'Currencies');
  assert.equal(findSettingMeta('taxes')?.title, 'Taxes (GST / VAT)');
  assert.equal(findSettingMeta('email-templates')?.title, 'Email Templates');
});

test('renderEmailTemplateText replaces known tokens safely and preserves unknown ones', () => {
  const output = renderEmailTemplateText('Hi {{customer_name}}, order {{order_number}} ({{unknown_var}}).');
  assert.equal(output, 'Hi Aarav Mehta, order ORD-1048 ({{unknown_var}}).');
});

test('validateSettingSection catches invalid values cleanly', () => {
  assert.ok(validateSettingSection('general', { storeName: '' }));
  assert.equal(validateSettingSection('general', { storeName: 'My Store' }), '');

  assert.ok(validateSettingSection('taxes', { defaultRate: 150 }));
  assert.equal(validateSettingSection('taxes', { defaultRate: 18 }), '');

  assert.ok(validateSettingSection('returns', { returnWindowDays: 120 }));
  assert.equal(validateSettingSection('returns', { returnWindowDays: 7 }), '');

  assert.ok(validateSettingSection('media', { maxUploadMb: 200 }));
  assert.equal(validateSettingSection('media', { maxUploadMb: 10 }), '');

  assert.ok(validateSettingSection('email', { senderEmail: 'not-an-email' }));
  assert.equal(validateSettingSection('email', { senderEmail: 'hello@store.com', smtpPort: 587 }), '');
});

test('validateStaffMember validates name, email, and allowed role', () => {
  assert.ok(validateStaffMember({ name: '', email: 'a@b.com', role: 'Owner' }));
  assert.ok(validateStaffMember({ name: 'Asha', email: 'bad', role: 'Owner' }));
  assert.ok(validateStaffMember({ name: 'Asha', email: 'a@b.com', role: 'SuperHacker' }));
  assert.equal(validateStaffMember({ name: 'Asha', email: 'a@b.com', role: 'Store Manager' }), '');
});
