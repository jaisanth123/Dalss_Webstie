'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { queueDailyDigest, queueLowStockTransitions } = require('../src/services/emailNotifications');

function notificationStore() {
  const documents = new Map();
  return {
    documents,
    async updateOne(filter, update) {
      if (!documents.has(filter.dedupeKey)) documents.set(filter.dedupeKey, update.$setOnInsert);
    },
  };
}

function itemModel(items) {
  return { find: () => ({ lean: async () => items }) };
}

test('low-stock transition is queued once per source and item', async () => {
  const store = notificationStore();
  const before = [{ _id: 'item-1', stock: 5, reorderLevel: 5, active: true }];
  const after = [{ _id: 'item-1', stock: 4, reorderLevel: 5, active: true, name: { en: 'Rice' }, unit: 'kg' }];

  await queueLowStockTransitions(before, after, 'entry:123', { NotificationModel: store, recipient: 'manager@example.com' });
  await queueLowStockTransitions(before, after, 'entry:123', { NotificationModel: store, recipient: 'manager@example.com' });

  assert.equal(store.documents.size, 1);
  assert.equal(store.documents.get('low:entry:123:item-1').payload.item.stock, 4);
});

test('daily digest stores all active low items once per IST day', async () => {
  const store = notificationStore();
  const now = new Date('2026-12-25T03:30:00.000Z');
  const config = { LOW_STOCK_EMAIL_TO: 'manager@example.com', LOW_STOCK_DIGEST_TIME: '09:00' };
  const items = [
    { _id: 'low', name: { en: 'Rice' }, stock: 2, reorderLevel: 5, unit: 'kg', active: true },
    { _id: 'ok', name: { en: 'Milk' }, stock: 10, reorderLevel: 5, unit: 'L', active: true },
    { _id: 'inactive', name: { en: 'Oil' }, stock: 0, reorderLevel: 3, unit: 'L', active: false },
  ];

  await queueDailyDigest(now, { ItemModel: itemModel(items), NotificationModel: store, config });
  await queueDailyDigest(now, { ItemModel: itemModel(items), NotificationModel: store, config });

  assert.equal(store.documents.size, 1);
  assert.equal(store.documents.get('digest:2026-12-25').payload.items.length, 1);
});

test('daily digest is not queued when there are no low-stock items', async () => {
  const store = notificationStore();
  await queueDailyDigest(new Date('2026-12-25T03:30:00.000Z'), {
    ItemModel: itemModel([{ _id: 'ok', stock: 5, reorderLevel: 5, active: true }]),
    NotificationModel: store,
    config: { LOW_STOCK_EMAIL_TO: 'manager@example.com', LOW_STOCK_DIGEST_TIME: '09:00' },
  });

  assert.equal(store.documents.size, 0);
});