'use strict';

const nodemailer = require('nodemailer');
const { Item, Notification } = require('../models');
const env = require('../config/env');
const { buildEmail, findLowStockTransitions, isDigestDue, isLowStock, istDayAndTime, retryDelayMs } = require('./notificationRules');

const POLL_INTERVAL_MS = 30_000;
const LOCK_DURATION_MS = 5 * 60_000;
const MAX_PER_TICK = 20;

function itemSnapshot(item) {
  const value = typeof item.toObject === 'function' ? item.toObject() : item;
  return {
    _id: String(value._id),
    name: value.name,
    stock: value.stock,
    reorderLevel: value.reorderLevel,
    unit: value.unit,
    active: value.active,
  };
}

function mailTransportOptions(config) {
  const options = { host: config.MAIL_HOST, port: config.MAIL_PORT, secure: config.MAIL_SECURE };
  if (config.MAIL_USER && config.MAIL_PASS) options.auth = { user: config.MAIL_USER, pass: config.MAIL_PASS };
  return options;
}

function hasSmtpConfig(config) {
  return Boolean(config.MAIL_HOST && config.MAIL_FROM && config.LOW_STOCK_EMAIL_TO);
}

async function insertOnce(model, document) {
  try {
    await model.updateOne({ dedupeKey: document.dedupeKey }, { $setOnInsert: document }, { upsert: true });
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
}

async function queueLowStockTransitions(beforeItems, afterItems, sourceKey, {
  NotificationModel = Notification,
  recipient = env.LOW_STOCK_EMAIL_TO,
} = {}) {
  if (!recipient) return 0;
  const transitions = findLowStockTransitions(beforeItems, afterItems);
  for (const item of transitions) {
    const snapshot = itemSnapshot(item);
    await insertOnce(NotificationModel, {
      channel: 'email',
      dedupeKey: `low:${sourceKey}:${snapshot._id}`,
      recipient,
      payload: { kind: 'low_stock', item: snapshot },
      status: 'pending',
      attempts: 0,
      nextAttemptAt: new Date(),
    });
  }
  return transitions.length;
}

async function queueDailyDigest(now = new Date(), {
  ItemModel = Item,
  NotificationModel = Notification,
  config = env,
} = {}) {
  if (!config.LOW_STOCK_EMAIL_TO || !isDigestDue(now, config.LOW_STOCK_DIGEST_TIME)) return false;
  const { day } = istDayAndTime(now);
  const items = (await ItemModel.find({ active: true }).lean()).filter(isLowStock).map(itemSnapshot);
  if (!items.length) return false;
  await insertOnce(NotificationModel, {
    channel: 'email',
    dedupeKey: `digest:${day}`,
    recipient: config.LOW_STOCK_EMAIL_TO,
    payload: { kind: 'digest', items },
    status: 'pending',
    attempts: 0,
    nextAttemptAt: now,
  });
  return true;
}

async function sendNext(NotificationModel, transporter, config, logger) {
  const now = new Date();
  const notification = await NotificationModel.findOneAndUpdate(
    {
      $or: [
        { status: 'pending', nextAttemptAt: { $lte: now } },
        { status: 'sending', lockedUntil: { $lte: now } },
      ],
    },
    {
      $set: { status: 'sending', lockedUntil: new Date(now.getTime() + LOCK_DURATION_MS) },
      $inc: { attempts: 1 },
    },
    { sort: { createdAt: 1 }, returnDocument: 'after' }
  );
  if (!notification) return false;

  try {
    const message = buildEmail(notification);
    await transporter.sendMail({
      from: config.MAIL_FROM,
      to: notification.recipient,
      subject: message.subject,
      text: message.text,
    });
    await NotificationModel.updateOne(
      { _id: notification._id },
      { $set: { status: 'sent', sentAt: new Date(), lockedUntil: null, lastError: '' } }
    );
  } catch (err) {
    await NotificationModel.updateOne(
      { _id: notification._id },
      {
        $set: {
          status: 'pending',
          lockedUntil: null,
          nextAttemptAt: new Date(Date.now() + retryDelayMs(notification.attempts)),
          lastError: String(err.code || err.name || 'delivery_failed').slice(0, 100),
        },
      }
    );
    logger.warn(`[email] delivery failed for notification ${notification._id}`);
  }
  return true;
}

function startEmailNotifications({ logger = console, config = env } = {}) {
  if (!config.LOW_STOCK_EMAIL_TO) {
    logger.info('[email] low-stock notifications are disabled; set LOW_STOCK_EMAIL_TO to enable them');
    return () => {};
  }

  const transporter = hasSmtpConfig(config) ? nodemailer.createTransport(mailTransportOptions(config)) : null;
  if (!transporter) logger.warn('[email] SMTP is not configured; notifications will remain queued');

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await queueDailyDigest(new Date(), { config });
      if (transporter) {
        for (let count = 0; count < MAX_PER_TICK; count += 1) {
          if (!(await sendNext(Notification, transporter, config, logger))) break;
        }
      }
    } catch (err) {
      logger.warn(`[email] notification worker error: ${err.name || 'error'}`);
    } finally {
      running = false;
    }
  };

  void tick();
  const timer = setInterval(tick, POLL_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { hasSmtpConfig, itemSnapshot, mailTransportOptions, queueDailyDigest, queueLowStockTransitions, startEmailNotifications };