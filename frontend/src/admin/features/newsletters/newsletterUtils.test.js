import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countSegmentSubscribers,
  normalizeTags,
  subscribersToCsv,
  summarizeNewsletters,
  validateCampaignForm,
  validateNewsletterSettings,
  validateSubscriberForm,
} from './newsletterUtils.js';

test('normalizeTags cleans duplicates and formats slugs', () => {
  assert.deepEqual(normalizeTags('VIP, Repeat Buyer, vip,  New!! '), ['vip', 'repeat-buyer', 'new']);
});

test('countSegmentSubscribers filters active audience segments accurately', () => {
  const now = new Date('2026-12-04T00:00:00Z').getTime();
  const subs = [
    { status: 'subscribed', source: 'checkout_optin', tags: ['vip'], subscribedAt: '2026-12-01T00:00:00Z' },
    { status: 'subscribed', source: 'footer_form', tags: ['repeat'], subscribedAt: '2026-09-10T00:00:00Z' },
    { status: 'unsubscribed', source: 'checkout_optin', tags: ['vip'], subscribedAt: '2026-12-02T00:00:00Z' },
  ];

  assert.equal(countSegmentSubscribers(subs, 'all_active', now), 2);
  assert.equal(countSegmentSubscribers(subs, 'checkout_buyers', now), 1);
  assert.equal(countSegmentSubscribers(subs, 'vip_tag', now), 2);
  assert.equal(countSegmentSubscribers(subs, 'recent_30d', now), 1);
});

test('summarizeNewsletters aggregates subscriber statuses and campaign rates', () => {
  const summary = summarizeNewsletters(
    [
      { status: 'subscribed' },
      { status: 'subscribed' },
      { status: 'pending' },
      { status: 'unsubscribed' },
      { status: 'bounced' },
    ],
    [
      { status: 'sent', recipientsCount: 200, openedCount: 100, clickedCount: 25 },
      { status: 'scheduled', recipientsCount: 0, openedCount: 0, clickedCount: 0 },
    ],
  );

  assert.equal(summary.totalSubscribers, 5);
  assert.equal(summary.active, 2);
  assert.equal(summary.pending, 1);
  assert.equal(summary.unsubscribed, 1);
  assert.equal(summary.bounced, 1);
  assert.equal(summary.sentCount, 1);
  assert.equal(summary.scheduledCount, 1);
  assert.equal(summary.avgOpenRate, 50);
  assert.equal(summary.avgClickRate, 12.5);
});

test('subscribersToCsv escapes commas, quotes, and formula prefixes properly', () => {
  const csv = subscribersToCsv([
    {
      email: 'aanya@example.com',
      name: 'Aanya, "VIP" Sharma',
      status: 'subscribed',
      source: 'footer_form',
      tags: ['vip', 'linen'],
      subscribedAt: '2026-12-01T10:00:00Z',
    },
    {
      email: 'formula@example.com',
      name: '=HYPERLINK("https://evil.example","Click")',
      status: 'subscribed',
      source: 'footer_form',
      tags: [],
      subscribedAt: '2026-12-02T10:00:00Z',
    },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes('"Aanya, ""VIP"" Sharma"'));
  assert.ok(lines[2].includes(`"'=HYPERLINK(""https://evil.example"",""Click"")"`));
});

test('subscriber, campaign, and settings validators catch invalid inputs', () => {
  assert.ok(validateSubscriberForm({ email: 'not-an-email', name: 'Ok' }).email);
  assert.deepEqual(validateSubscriberForm({ email: 'shopper@example.com', name: 'Riya' }), {});

  const badCampaign = validateCampaignForm({
    subject: 'Hi',
    body: 'Too short',
    ctaUrl: 'javascript:alert(1)',
    status: 'scheduled',
    scheduledAt: '',
  });
  assert.ok(badCampaign.subject);
  assert.ok(badCampaign.body);
  assert.ok(badCampaign.ctaUrl);
  assert.ok(badCampaign.scheduledAt);

  assert.deepEqual(
    validateCampaignForm({
      subject: 'Winter Linen Drop Is Live',
      body: 'Explore breathable heavyweight linen essentials crafted for winter layering.',
      ctaUrl: '/shop?category=new-arrivals',
      status: 'draft',
    }),
    {},
  );

  assert.ok(
    validateNewsletterSettings({ senderName: '', replyToEmail: 'bad', signupHeading: '' }).replyToEmail,
  );
});
