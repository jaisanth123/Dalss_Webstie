'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const env = require('../src/config/env');

test('physical counts queue once per low-stock crossing and re-arm after recovery', async () => {
  const mongod = await MongoMemoryServer.create();
  const previousRecipient = env.LOW_STOCK_EMAIL_TO;

  try {
    await require('../src/config/db').connectDB(mongod.getUri());
    const { Item, Notification } = require('../src/models');
    const { countItem, createEntry, undoEntry } = require('../src/services/stock');
    const item = await Item.create({
      name: { en: 'Rice', ta: '' },
      category: 'groceries',
      unit: 'kg',
      stock: 5,
      reorderLevel: 5,
    });
    const user = { _id: new mongoose.Types.ObjectId(), role: 'manager' };
    env.LOW_STOCK_EMAIL_TO = 'manager@example.com';

    await countItem(user, item._id, { count: 4, clientId: 'count-low-1' });
    await countItem(user, item._id, { count: 3, clientId: 'count-still-low' });
    await countItem(user, item._id, { count: 5, clientId: 'count-recover' });
    await countItem(user, item._id, { count: 4, clientId: 'count-low-2' });

    const usageItem = await Item.create({
      name: { en: 'Milk', ta: '' },
      category: 'dairy',
      unit: 'L',
      stock: 5,
      reorderLevel: 5,
    });
    const usage = {
      type: 'usage',
      lines: [{ item: String(usageItem._id), qty: 1 }],
      clientId: 'usage-low-1',
    };
    const firstUsage = await createEntry(user, usage);
    await createEntry(user, usage);
    await undoEntry(user, firstUsage.body.entry._id);
    await createEntry(user, { ...usage, clientId: 'usage-low-2' });

    const undoItem = await Item.create({
      name: { en: 'Oil', ta: '' },
      category: 'groceries',
      unit: 'L',
      stock: 4,
      reorderLevel: 5,
    });
    const purchase = await createEntry(user, {
      type: 'purchase',
      lines: [{ item: String(undoItem._id), qty: 2 }],
      clientId: 'purchase-recover',
    });
    await undoEntry(user, purchase.body.entry._id);

    assert.equal(await Notification.countDocuments({ channel: 'email' }), 5);
  } finally {
    env.LOW_STOCK_EMAIL_TO = previousRecipient;
    await mongoose.disconnect();
    await mongod.stop();
  }
});