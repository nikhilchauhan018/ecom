import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAMPLE_PRODUCTS_CSV,
  buildCsv,
  escapeCsvCell,
  parseProductsCsv,
  validateBackupPayload,
} from './toolsUtils.js';

test('escapeCsvCell neutralizes spreadsheet formula injection and quotes commas', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('+cmd|calc'), "'+cmd|calc");
  assert.equal(escapeCsvCell('Kurta, Cotton'), '"Kurta, Cotton"');
  assert.equal(escapeCsvCell('Simple'), 'Simple');
});

test('buildCsv outputs UTF-8 BOM with headers and rows', () => {
  const csv = buildCsv(
    [
      { label: 'Name', key: 'name' },
      { label: 'Price', get: (r) => r.price },
    ],
    [{ name: 'Linen Shirt', price: 1499 }],
  );
  assert.ok(csv.startsWith('\uFEFFName,Price'));
  assert.ok(csv.includes('Linen Shirt,1499'));
});

test('parseProductsCsv validates sample CSV and reports row errors cleanly without throwing', () => {
  const good = parseProductsCsv(SAMPLE_PRODUCTS_CSV);
  assert.equal(good.validRows.length, 3);
  assert.equal(good.errors.length, 0);
  assert.equal(good.validRows[0].name, 'Cotton Everyday Kurta');
  assert.equal(good.validRows[0].price, 1499);

  const bad = parseProductsCsv('name,sku,price\n,SKU-1,100\nShirt,SKU-2,not-a-number\nGood,SKU-3,500');
  assert.equal(bad.validRows.length, 1);
  assert.equal(bad.errors.length, 2);
});

test('validateBackupPayload only accepts allowlisted keys and rejects invalid JSON', () => {
  assert.equal(validateBackupPayload('not-json').ok, false);
  assert.equal(validateBackupPayload(JSON.stringify({ app: 'other', version: 1 })).ok, false);

  const valid = validateBackupPayload(
    JSON.stringify({
      app: 'ecom-store-backup',
      version: 1,
      createdAt: '2026-09-29T10:00:00.000Z',
      storage: {
        ecom_tools_maintenance_v1: { enabled: false },
        malicious_unknown_key: { evil: true },
      },
    }),
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.restoredKeys, 1);
  assert.equal(Object.keys(valid.data.storage).includes('malicious_unknown_key'), false);
});

test('validateBackupPayload strips prototype-pollution keys, secrets, custom JS, and unsafe media URLs', () => {
  const raw =
    '{"app":"ecom-store-backup","version":1,"createdAt":"2026-09-29T10:00:00.000Z","storage":{' +
    '"ecom_appearance_config_v1":{"__proto__":{"polluted":true},"customCode":{"enableJs":true,"footerJs":"alert(1)","headerHtml":"<svg/onload=alert(1)><b>Hi</b>"}},' +
    '"ecom_store_settings_v1":{"email":{"smtpHost":"smtp.example.com","smtpPassword":"secret-password"}},' +
    '"ecom_media_library_v1":{"items":[{"id":"1","url":"javascript:alert(1)"},{"id":"2","url":"https://cdn.example.com/a.webp"}]}' +
    '}}';

  const result = validateBackupPayload(raw);
  assert.equal(result.ok, true);
  assert.equal(({}).polluted, undefined);
  assert.equal(result.data.storage.ecom_appearance_config_v1.customCode.enableJs, false);
  assert.equal(result.data.storage.ecom_appearance_config_v1.customCode.footerJs, '');
  assert.equal('smtpPassword' in result.data.storage.ecom_store_settings_v1.email, false);
  assert.equal(result.data.storage.ecom_media_library_v1.items[0].url, '');
  assert.equal(result.data.storage.ecom_media_library_v1.items[1].url, 'https://cdn.example.com/a.webp');
});

