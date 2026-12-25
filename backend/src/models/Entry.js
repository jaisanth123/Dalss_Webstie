'use strict';
const mongoose = require('mongoose');
const { jsonOpts } = require('./common');

const TYPES = ['purchase', 'usage', 'dish', 'wastage', 'adjustment'];
const REASONS = ['spoiled', 'spilled', 'returned'];

const lineSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
    // Denormalised for fast report aggregation (item category rarely changes).
    category: { type: String },
    qty: { type: Number, required: true },
    unitPrice: { type: Number, default: 0 },
    amount: { type: Number, default: 0 },
    // purchase only: item.lastPrice before this purchase, restored on undo.
    prevPrice: { type: Number, select: true },
  },
  { _id: false }
);

const entrySchema = new mongoose.Schema(
  {
    type: { type: String, enum: TYPES, required: true },
    clientId: { type: String, required: true, trim: true, maxlength: 100 },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: Date, default: Date.now },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    dish: { type: mongoose.Schema.Types.ObjectId, ref: 'Dish', default: null },
    portions: { type: Number, default: null },
    reason: { type: String, enum: [...REASONS, null], default: null },
    note: { type: String, default: '', maxlength: 500 },
    lines: { type: [lineSchema], default: [] },
    discount: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    voided: { type: Boolean, default: false },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    toJSON: {
      ...jsonOpts,
      transform(doc, ret) {
        delete ret.id;
        if (Array.isArray(ret.lines)) ret.lines.forEach((l) => delete l.prevPrice);
        return ret;
      },
    },
  }
);

entrySchema.index({ clientId: 1 }, { unique: true });
entrySchema.index({ date: -1 });
entrySchema.index({ type: 1, date: -1 });
entrySchema.index({ 'lines.item': 1, date: -1 });

entrySchema.statics.TYPES = TYPES;
entrySchema.statics.REASONS = REASONS;

/** Standard population used for every Entry returned by the API. */
entrySchema.statics.POPULATE = [
  { path: 'user', select: '_id name' },
  { path: 'supplier', select: '_id name' },
  { path: 'dish', select: '_id name photo' },
  { path: 'lines.item', select: '_id name unit category photo' },
];

module.exports = mongoose.model('Entry', entrySchema);
