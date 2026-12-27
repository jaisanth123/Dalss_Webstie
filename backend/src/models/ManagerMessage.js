'use strict';
const mongoose = require('mongoose');

const managerMessageSchema = new mongoose.Schema(
  {
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    category: { type: String, enum: ['general', 'task', 'reminder', 'urgent'], default: 'task', required: true },
    title: { type: String, default: '', trim: true, maxlength: 120 },
    body: { type: String, default: '', trim: true, maxlength: 2000 },
    voiceNote: { type: String, default: '', maxlength: 4 * 1024 * 1024 },
    voiceDuration: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['pending', 'in_progress', 'done'], default: 'pending', required: true },
    dueAt: { type: Date, default: null },
    acknowledgedAt: { type: Date, default: null },
    pushCount: { type: Number, default: 0 },
    lastPushedAt: { type: Date, default: null },
    viewedAt: { type: Date, default: null },
    doneAt: { type: Date, default: null },
  },
  { timestamps: true }
);

managerMessageSchema.index({ recipient: 1, status: 1, createdAt: -1 });
managerMessageSchema.index({ sender: 1, createdAt: -1 });

managerMessageSchema.statics.CATEGORIES = ['general', 'task', 'reminder', 'urgent'];

module.exports = mongoose.model('ManagerMessage', managerMessageSchema);