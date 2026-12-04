import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeSliderKey,
  reorderItems,
  sliderStatusLabel,
  sliderStatusTone,
  summarizeSliders,
  validateSlideForm,
  validateSliderForm,
} from './sliderUtils.js';

test('slider status labels, tones, and key normalization work cleanly', () => {
  assert.equal(sliderStatusLabel('published'), 'Published');
  assert.equal(sliderStatusTone('published'), 'ok');
  assert.equal(sliderStatusTone('draft'), 'wait');
  assert.equal(normalizeSliderKey('Home Hero Slider 2026!'), 'home-hero-slider-2026');
});

test('summarizeSliders counts published sliders and active slides', () => {
  const summary = summarizeSliders([
    { status: 'published', slides: [{ active: true }, { active: false }, { active: true }] },
    { status: 'draft', slides: [{ active: true }] },
  ]);
  assert.equal(summary.totalSliders, 2);
  assert.equal(summary.publishedSliders, 1);
  assert.equal(summary.totalSlides, 4);
  assert.equal(summary.activeSlides, 3);
});

test('reorderItems moves slides up and down and updates order numbers', () => {
  const items = [{ id: 'a', order: 1 }, { id: 'b', order: 2 }, { id: 'c', order: 3 }];
  const movedUp = reorderItems(items, 1, 'up');
  assert.deepEqual(movedUp.map((x) => [x.id, x.order]), [['b', 1], ['a', 2], ['c', 3]]);

  const movedDown = reorderItems(items, 1, 'down');
  assert.deepEqual(movedDown.map((x) => [x.id, x.order]), [['a', 1], ['c', 2], ['b', 3]]);

  const bounded = reorderItems(items, 0, 'up');
  assert.deepEqual(bounded.map((x) => x.id), ['a', 'b', 'c']);
});

test('slider and slide validators enforce required fields and safe URLs', () => {
  assert.equal(validateSliderForm({ name: '', autoplay: true, autoplaySpeed: 5000 }), 'Slider name is required.');
  assert.equal(validateSliderForm({ name: 'Hero', autoplay: true, autoplaySpeed: 500 }), 'Autoplay interval must be at least 1500 ms.');
  assert.equal(validateSliderForm({ name: 'Hero', autoplay: true, autoplaySpeed: 5000 }), '');

  assert.equal(validateSlideForm({ title: '', ctaUrl: '/shop' }), 'Slide headline title is required.');
  assert.equal(validateSlideForm({ title: 'Sale', ctaUrl: 'javascript:alert(1)' }), 'Target URL must start with / or https://.');
  assert.equal(validateSlideForm({ title: 'Sale', ctaUrl: '/shop?category=sale' }), '');
});
