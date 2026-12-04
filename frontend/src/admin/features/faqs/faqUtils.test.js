import test from 'node:test';
import assert from 'node:assert/strict';
import {
  faqStatusLabel,
  faqStatusTone,
  reorderFaqItems,
  slugifyFaqCategory,
  summarizeFaqs,
  validateFaqCategoryForm,
  validateFaqForm,
} from './faqUtils.js';

test('status helpers and slugify normalize FAQ category slugs cleanly', () => {
  assert.equal(faqStatusLabel('published'), 'Published');
  assert.equal(faqStatusLabel('draft'), 'Draft');
  assert.equal(faqStatusTone('published'), 'success');
  assert.equal(faqStatusTone('draft'), 'neutral');
  assert.equal(slugifyFaqCategory('Orders & Shipping!!'), 'orders-shipping');
});

test('summarizeFaqs computes counts and helpful percentage safely', () => {
  const summary = summarizeFaqs(
    [
      { status: 'published', featured: true, helpfulYes: 40, helpfulNo: 10 },
      { status: 'published', featured: false, helpfulYes: 35, helpfulNo: 15 },
      { status: 'draft', featured: false, helpfulYes: 0, helpfulNo: 0 },
    ],
    [
      { id: 'c1', status: 'published' },
      { id: 'c2', status: 'draft' },
    ],
  );

  assert.equal(summary.total, 3);
  assert.equal(summary.published, 2);
  assert.equal(summary.draft, 1);
  assert.equal(summary.featured, 1);
  assert.equal(summary.activeCategories, 1);
  assert.equal(summary.totalCategories, 2);
  assert.equal(summary.helpfulRate, 75);
  assert.equal(summary.helpfulVotes, 100);
});

test('reorderFaqItems moves FAQ rows up/down and re-indexes order', () => {
  const items = [
    { id: 'f1', order: 1 },
    { id: 'f2', order: 2 },
    { id: 'f3', order: 3 },
  ];
  const movedUp = reorderFaqItems(items, 2, 'up');
  assert.deepEqual(movedUp.map((i) => i.id), ['f1', 'f3', 'f2']);
  assert.deepEqual(movedUp.map((i) => i.order), [1, 2, 3]);

  const boundary = reorderFaqItems(items, 0, 'up');
  assert.deepEqual(boundary.map((i) => i.id), ['f1', 'f2', 'f3']);
});

test('FAQ and category validators enforce required fields and ranges', () => {
  const badFaq = validateFaqForm({
    question: 'Short',
    answer: 'Too short',
    categoryId: '',
    placements: [],
    order: 0,
  });
  assert.ok(badFaq.question);
  assert.ok(badFaq.answer);
  assert.ok(badFaq.categoryId);
  assert.ok(badFaq.placements);
  assert.ok(badFaq.order);

  const goodFaq = validateFaqForm({
    question: 'How long does standard delivery take?',
    answer: 'Standard delivery takes 3 to 5 business days across all serviceable pin codes.',
    categoryId: 'cat-shipping',
    placements: ['help_center', 'product_page'],
    order: 1,
  });
  assert.deepEqual(goodFaq, {});

  const badCat = validateFaqCategoryForm({ name: '', slug: '', order: 0 });
  assert.ok(badCat.name);
  assert.ok(badCat.slug);
  assert.ok(badCat.order);

  const goodCat = validateFaqCategoryForm({ name: 'Returns & Refunds', slug: '', order: 2 });
  assert.deepEqual(goodCat, {});
});
