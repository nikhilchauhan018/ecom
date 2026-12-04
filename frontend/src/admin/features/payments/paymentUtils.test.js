import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateFee,
  calculateNetAmount,
  canRefundTransaction,
  formatFeeSummary,
  normalizeMethodCode,
  summarizeTransactions,
  transactionStatusLabel,
  transactionStatusTone,
  validateRefundAmount,
} from './paymentUtils.js';

test('transaction status labels and pill tones map cleanly', () => {
  assert.equal(transactionStatusLabel('completed'), 'Completed');
  assert.equal(transactionStatusLabel('partially_refunded'), 'Partially refunded');
  assert.equal(transactionStatusTone('completed'), 'ok');
  assert.equal(transactionStatusTone('pending'), 'wait');
  assert.equal(transactionStatusTone('failed'), 'bad');
  assert.equal(transactionStatusTone('refunded'), 'bad');
});

test('fee and net settlement math clamps negatives', () => {
  assert.equal(calculateFee(1000, 2.5, 10), 35);
  assert.equal(calculateNetAmount(1000, 35, 200), 765);
  assert.equal(calculateNetAmount(100, 50, 200), 0);
});

test('summarizeTransactions aggregates gross, net, pending, and refunded volumes', () => {
  const summary = summarizeTransactions([
    { amount: 2000, netAmount: 1940, refundedAmount: 0, status: 'completed' },
    { amount: 1000, netAmount: 580, refundedAmount: 400, status: 'partially_refunded' },
    { amount: 800, netAmount: 800, refundedAmount: 0, status: 'pending' },
    { amount: 500, netAmount: 0, refundedAmount: 500, status: 'refunded' },
    { amount: 400, netAmount: 0, refundedAmount: 0, status: 'failed' },
  ]);

  assert.equal(summary.count, 5);
  assert.equal(summary.completedCount, 2);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.failedCount, 1);
  assert.equal(summary.grossVolume, 3000);
  assert.equal(summary.netVolume, 2520);
  assert.equal(summary.pendingVolume, 800);
  assert.equal(summary.refundedVolume, 900);
});

test('refund eligibility and validation enforce refundable balance', () => {
  assert.equal(canRefundTransaction({ status: 'completed', amount: 1200, refundedAmount: 0 }), true);
  assert.equal(canRefundTransaction({ status: 'partially_refunded', amount: 1200, refundedAmount: 400 }), true);
  assert.equal(canRefundTransaction({ status: 'refunded', amount: 1200, refundedAmount: 1200 }), false);
  assert.equal(canRefundTransaction({ status: 'failed', amount: 1200, refundedAmount: 0 }), false);

  assert.equal(validateRefundAmount(0, 1200, 0), 'Enter an amount greater than 0.');
  assert.equal(validateRefundAmount(900, 1200, 400), 'Amount cannot exceed refundable balance (800).');
  assert.equal(validateRefundAmount(800, 1200, 400), '');
});

test('payment method helpers format fees and normalize codes', () => {
  const money = (v) => `₹${v}`;
  assert.equal(formatFeeSummary({ feePercent: 0, fixedFee: 0 }, money), 'No processing fee');
  assert.equal(formatFeeSummary({ feePercent: 2.9, fixedFee: 3 }, money), '2.9% + ₹3');
  assert.equal(normalizeMethodCode('Apple Pay (Express)!'), 'apple_pay_express');
});
