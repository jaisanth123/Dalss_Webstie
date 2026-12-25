'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { once } = require('node:events');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { signToken } = require('../src/middleware/auth');

test('manager messages are recipient-scoped and statuses sync to the manager', async () => {
  const mongod = await MongoMemoryServer.create();
  let server;

  try {
    await require('../src/config/db').connectDB(mongod.getUri());
    const { User } = require('../src/models');
    const createUser = async (name, role) => {
      const user = new User({ name, role, pinHash: 'test-hash' });
      await user.save();
      return user;
    };
    const manager = await createUser('Manager', 'manager');
    const otherManager = await createUser('Other Manager', 'manager');
    const recipient = await createUser('Cook', 'cook');
    const other = await createUser('Store keeper', 'storekeeper');

    const app = require('../src/app').createApp();
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api/messages`;
    const request = (user, path = '', options = {}) =>
      fetch(`${base}${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${signToken(user)}`,
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...options.headers,
        },
      });

    const deniedCreate = await request(recipient, '', {
      method: 'POST',
      body: JSON.stringify({ recipientId: String(other._id), body: 'Please clean the prep table.' }),
    });
    assert.equal(deniedCreate.status, 403);

    const createdResponse = await request(manager, '', {
      method: 'POST',
      body: JSON.stringify({ recipientId: String(recipient._id), category: 'urgent', title: 'Before lunch', body: 'Please clean the prep table.' }),
    });
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    assert.equal(created.status, 'pending');
    assert.equal(created.category, 'urgent');
    assert.equal(created.recipient.name, 'Cook');

    const recipientInbox = await (await request(recipient)).json();
    assert.equal(recipientInbox.length, 1);
    assert.equal(recipientInbox[0].sender.name, 'Manager');
    assert.equal((await (await request(other)).json()).length, 0);

    const deniedUpdate = await request(other, `/${created._id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'done' }),
    });
    assert.equal(deniedUpdate.status, 404);

    const viewedResponse = await request(recipient, `/${created._id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'in_progress' }),
    });
    assert.equal((await viewedResponse.json()).status, 'in_progress');
    assert.equal((await (await request(manager)).json())[0].status, 'in_progress');

    const doneResponse = await request(recipient, `/${created._id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'done' }),
    });
    assert.equal((await doneResponse.json()).status, 'done');
    assert.equal((await (await request(manager)).json())[0].status, 'done');

    const deniedDelete = await request(otherManager, `/${created._id}`, { method: 'DELETE' });
    assert.equal(deniedDelete.status, 404);
    const recipientDelete = await request(recipient, `/${created._id}`, { method: 'DELETE' });
    assert.equal(recipientDelete.status, 403);

    const deleteResponse = await request(manager, `/${created._id}`, { method: 'DELETE' });
    assert.equal(deleteResponse.status, 204);
    assert.equal((await (await request(manager)).json()).length, 0);
    assert.equal((await (await request(recipient)).json()).length, 0);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await mongod.stop();
  }
});