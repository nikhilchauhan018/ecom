import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyBulkPriceAdjustment,
  calculateDiscountPercent,
  calculateMargin,
  exportPricesCsv,
  summarizePrices,
  validateVariantPrice,
} from './priceUtils.js';

test('calculates discount percentage and margin accurately', () => {
  assert.equal(calculateDiscountPercent(1000, 800), 20);
  assert.equal(calculateDiscountPercent(1000, null), 0);
  assert.equal(calculateDiscountPercent(1000, 1200), 0);

  const regular = calculateMargin(1000, 400, null);
  assert.equal(regular.effectivePrice, 1000);
  assert.equal(regular.profit, 600);
  assert.equal(regular.marginPercent, 60);

  const sale = calculateMargin(1000, 400, 800);
  assert.equal(sale.effectivePrice, 800);
  assert.equal(sale.marginPercent, 50);
});

test('validates base price, sale price, and cost rules', () => {
  assert.equal(validateVariantPrice({ price: 0, salePrice: '', cost: 100 }), 'Base price must be greater than 0.');
  assert.equal(validateVariantPrice({ price: 500, salePrice: 500, cost: 200 }), 'Sale price must be lower than base price.');
  assert.equal(validateVariantPrice({ price: 500, salePrice: 400, cost: -5 }), 'Cost cannot be negative.');
  assert.equal(validateVariantPrice({ price: 500, salePrice: 400, cost: 200 }), '');
});

test('applies bulk pricing adjustments safely', () => {
  assert.deepEqual(
    applyBulkPriceAdjustment({ price: 1000, salePrice: null }, { mode: 'set_sale_percent', percent: 15 }),
    { price: 1000, salePrice: 850 },
  );
  assert.deepEqual(
    applyBulkPriceAdjustment({ price: 1000, salePrice: 800 }, { mode: 'clear_sale' }),
    { price: 1000, salePrice: null },
  );
  assert.deepEqual(
    applyBulkPriceAdjustment({ price: 1000, salePrice: 950 }, { mode: 'decrease_price', percent: 10 }),
    { price: 900, salePrice: null },
  );
});

test('summarizes pricing rows and neutralizes CSV formulas', () => {
  const rows = [
    { productName: '=CMD()', variantLabel: 'M / Sage', sku: 'SKU-1', category: 'Kurtis', price: 1000, salePrice: 800, cost: 400 },
    { productName: 'Linen Shirt', variantLabel: 'L / White', sku: 'SKU-2', category: 'Shirts', price: 1200, salePrice: null, cost: 600 },
  ];
  const summary = summarizePrices(rows);
  assert.equal(summary.totalVariants, 2);
  assert.equal(summary.onSaleCount, 1);
  assert.equal(summary.averagePrice, 1000);
  assert.equal(summary.avgMarginPercent, 50);

  const csv = exportPricesCsv(rows);
  assert.match(csv, /"'=CMD\(\)"/);
});
