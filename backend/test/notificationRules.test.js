'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildEmail,
  findLowStockTransitions,
  isDigestDue,
  isLowStock,
  istDayAndTime,
  retryDelayMs,
} = require('../src/services/notificationRules');

test('low stock uses a strict threshold and ignores inactive items', () => {
  assert.equal(isLowStock({ stock: 5, reorderLevel: 5, active: true }), false);
  assert.equal(isLowStock({ stock: 4.99, reorderLevel: 5, active: true }), true);
  assert.equal(isLowStock({ stock: 0, reorderLevel: 5, active: false }), false);
});

test('transitions include new or newly-low active items only', () => {
  const before = [
    { _id: 'same', stock: 2, reorderLevel: 5, active: true },
    { _id: 'recovering', stock: 1, reorderLevel: 5, active: true },
  ];
  const after = [
    { _id: 'same', stock: 1, reorderLevel: 5, active: true },
    { _id: 'recovering', stock: 5, reorderLevel: 5, active: true },
    { _id: 'new', stock: 0, reorderLevel: 2, active: true },
    { _id: 'inactive', stock: 0, reorderLevel: 2, active: false },
  ];

  assert.deepEqual(findLowStockTransitions(before, after).map((item) => item._id), ['new']);
  assert.deepEqual(
    findLowStockTransitions([{ _id: 'was-ok', stock: 5, reorderLevel: 5, active: true }], [
      { _id: 'was-ok', stock: 4, reorderLevel: 5, active: true },
    ]).map((item) => item._id),
    ['was-ok']
  );
});

test('digest timing follows IST and becomes due at the configured minute', () => {
  const beforeNineIst = new Date('2026-12-25T03:29:00.000Z');
  const atNineIst = new Date('2026-12-25T03:30:00.000Z');

  assert.deepEqual(istDayAndTime(beforeNineIst), { day: '2026-12-25', time: '08:59' });
  assert.equal(isDigestDue(beforeNineIst, '09:00'), false);
  assert.equal(isDigestDue(atNineIst, '09:00'), true);
});

test('retry delay grows exponentially and is capped at six hours', () => {
  assert.equal(retryDelayMs(1), 30_000);
  assert.equal(retryDelayMs(3), 120_000);
  assert.equal(retryDelayMs(20), 6 * 60 * 60 * 1000);
});

test('email content includes low-stock details and digest entries', () => {
  const alert = buildEmail({
    payload: { kind: 'low_stock', item: { name: { en: 'Rice' }, stock: 2, reorderLevel: 5, unit: 'kg' } },
  });
  const digest = buildEmail({
    payload: {
      kind: 'digest',
      items: [{ name: { en: 'Rice' }, stock: 2, reorderLevel: 5, unit: 'kg' }],
    },
  });

  assert.equal(alert.subject, 'Low stock: Rice');
  assert.match(alert.text, /Current stock: 2 kg/);
  assert.match(digest.text, /Rice: 2 kg \(reorder at 5 kg\)/);
});