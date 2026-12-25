'use strict';
const mongoose = require('mongoose');

const managerMessageSchema = new mongoose.Schema(
  {
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    category: { type: String, enum: ['general', 'task', 'reminder', 'urgent'], default: 'general', required: true },
    title: { type: String, default: '', trim: true, maxlength: 120 },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: ['pending', 'in_progress', 'done'], default: 'pending', required: true },
    viewedAt: { type: Date, default: null },
    doneAt: { type: Date, default: null },
  },
  { timestamps: true }
);

managerMessageSchema.index({ recipient: 1, status: 1, createdAt: -1 });
managerMessageSchema.index({ sender: 1, createdAt: -1 });

managerMessageSchema.statics.CATEGORIES = ['general', 'task', 'reminder', 'urgent'];

module.exports = mongoose.model('ManagerMessage', managerMessageSchema);