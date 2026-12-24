'use strict';
const mongoose = require('mongoose');
const { nameSchema, jsonOpts } = require('./common');

const CATEGORIES = ['meat', 'vegetables', 'groceries', 'dairy'];
const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pack'];

const itemSchema = new mongoose.Schema(
  {
    name: { type: nameSchema, required: true },
    category: { type: String, enum: { values: CATEGORIES, message: 'Invalid category' }, required: true },
    unit: { type: String, enum: { values: UNITS, message: 'Invalid unit' }, required: true },
    stock: { type: Number, default: 0 },
    reorderLevel: { type: Number, default: 0, min: [0, 'Reorder level cannot be negative'] },
    lastPrice: { type: Number, default: 0, min: [0, 'Price cannot be negative'] },
    packUnit: { type: String, default: '', trim: true, maxlength: 30 },
    packSize: { type: Number, default: 0, min: [0, 'Pack size cannot be negative'] },
    photo: { type: String, default: '', maxlength: 2000 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: jsonOpts, toObject: { virtuals: true } }
);

itemSchema.virtual('low').get(function low() {
  return (this.stock ?? 0) < (this.reorderLevel ?? 0);
});

itemSchema.index({ category: 1, 'name.en': 1 });

itemSchema.statics.CATEGORIES = CATEGORIES;
itemSchema.statics.UNITS = UNITS;

module.exports = mongoose.model('Item', itemSchema);
