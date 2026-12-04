import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adStatusLabel,
  adStatusTone,
  calculateCtr,
  formatCtr,
  getPlacementMeta,
  normalizeAdKey,
  summarizeAds,
  validateAdForm,
} from './adUtils.js';

test('placement metadata resolves Home ad slots and fallback cleanly', () => {
  assert.equal(getPlacementMeta('home_after_categories').shortLabel, 'Below Categories');
  assert.equal(getPlacementMeta('home_season_promo').shortLabel, 'Season Spotlight');
  assert.equal(getPlacementMeta('unknown_slot').code, 'home_after_categories');
});

test('status labels and pill tones map cleanly', () => {
  assert.equal(adStatusLabel('published'), 'Published');
  assert.equal(adStatusTone('published'), 'ok');
  assert.equal(adStatusTone('scheduled'), 'wait');
  assert.equal(adStatusTone('expired'), 'bad');
});

test('CTR calculation and ad summary handle zero impressions safely', () => {
  assert.equal(calculateCtr(50, 0), 0);
  assert.equal(calculateCtr(125, 2500), 5);
  assert.equal(formatCtr(3190, 42860), '7.44%');

  const summary = summarizeAds([
    { status: 'published', impressions: 1000, clicks: 50 },
    { status: 'scheduled', impressions: 0, clicks: 0 },
    { status: 'published', impressions: 1000, clicks: 150 },
  ]);
  assert.equal(summary.total, 3);
  assert.equal(summary.published, 2);
  assert.equal(summary.scheduled, 1);
  assert.equal(summary.impressions, 2000);
  assert.equal(summary.clicks, 200);
  assert.equal(summary.avgCtr, 10);
});

test('normalizeAdKey and validateAdForm enforce clean inputs', () => {
  assert.equal(normalizeAdKey('Home Strip Festive 2026!'), 'HOME-STRIP-FESTIVE-2026');
  assert.equal(validateAdForm({ name: '', title: 'Sale', placement: 'home_after_categories' }), 'Ad name is required.');
  assert.equal(validateAdForm({ name: 'Test', title: '', placement: 'home_after_categories' }), 'Headline title is required.');
  assert.equal(
    validateAdForm({ name: 'Test', title: 'Sale', placement: 'home_after_categories', startsAt: '2026-10-10', endsAt: '2026-10-01' }),
    'End date cannot be earlier than start date.',
  );
  assert.equal(
    validateAdForm({ name: 'Test', title: 'Sale', placement: 'home_after_categories', ctaUrl: 'javascript:alert(1)' }),
    'Target URL must start with / (storefront path) or https://.',
  );
  assert.equal(
    validateAdForm({ name: 'Test', title: 'Sale', placement: 'home_after_categories', ctaUrl: '/shop?category=sale' }),
    '',
  );
});
