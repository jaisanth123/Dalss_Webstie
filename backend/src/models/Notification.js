'use strict';
const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    channel: { type: String, enum: ['email'], default: 'email', required: true },
    dedupeKey: { type: String, required: true, unique: true },
    recipient: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['pending', 'sending', 'sent'], default: 'pending', required: true },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    lockedUntil: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    lastError: { type: String, default: '' },
  },
  { timestamps: true }
);

notificationSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });

module.exports = mongoose.model('Notification', notificationSchema);