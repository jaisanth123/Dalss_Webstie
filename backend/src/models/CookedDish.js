'use strict';
const mongoose = require('mongoose');
const { jsonOpts } = require('./common');

const UNITS = ['persons', 'kg', 'g', 'pcs', 'ml', 'L'];
const SOURCES = ['fresh', 'reused'];
const MODES = ['bulk', 'serve_now'];

const cookedDishSchema = new mongoose.Schema(
  {
    dish: { type: mongoose.Schema.Types.ObjectId, ref: 'Dish', required: true },
    // IST calendar day 'YYYY-MM-DD' on which this dish is available to serve.
    serviceDate: { type: String, required: true, index: true },
    // Original creation timestamp (preserved when carried over as reused to tomorrow).
    originalDate: { type: Date, required: true, default: Date.now },
    qty: { type: Number, required: true, min: 0 },
    remainingQty: { type: Number, required: true, min: 0 },
    unit: { type: String, enum: UNITS, default: 'persons' },
    cookMode: { type: String, enum: MODES, default: 'bulk' },
    source: { type: String, enum: SOURCES, default: 'fresh' },
    reusedFrom: { type: mongoose.Schema.Types.ObjectId, ref: 'CookedDish', default: null },
    usedQty: { type: Number, default: 0, min: 0 },
    wastedQty: { type: Number, default: 0, min: 0 },
    reusedQty: { type: Number, default: 0, min: 0 },
    entry: { type: mongoose.Schema.Types.ObjectId, ref: 'Entry', default: null },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    note: { type: String, default: '', maxlength: 300 },
  },
  { timestamps: true, toJSON: jsonOpts }
);

cookedDishSchema.index({ serviceDate: 1, createdAt: -1 });
cookedDishSchema.statics.UNITS = UNITS;
cookedDishSchema.statics.SOURCES = SOURCES;
cookedDishSchema.statics.MODES = MODES;
cookedDishSchema.statics.POPULATE = [
  { path: 'dish', select: '_id name photo recipe' },
  { path: 'user', select: '_id name' },
];

module.exports = mongoose.model('CookedDish', cookedDishSchema);
