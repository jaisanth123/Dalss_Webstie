'use strict';
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { jsonOpts } = require('./common');

const ROLES = ['manager', 'storekeeper', 'cook'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: 60 },
    role: { type: String, enum: { values: ROLES, message: 'Invalid role' }, required: true },
    color: { type: String, default: '#2563eb', match: [/^#[0-9a-fA-F]{6}$/, 'Color must be a hex like #1a2b3c'] },
    lang: { type: String, enum: ['en', 'ta'], default: 'en' },
    pinHash: { type: String, required: true, select: false },
    active: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    toJSON: {
      ...jsonOpts,
      transform(doc, ret) {
        delete ret.id;
        delete ret.pinHash;
        return ret;
      },
    },
  }
);

userSchema.methods.setPin = async function setPin(pin) {
  this.pinHash = await bcrypt.hash(String(pin), 10);
};

userSchema.methods.checkPin = function checkPin(pin) {
  if (!this.pinHash) return Promise.resolve(false);
  return bcrypt.compare(String(pin), this.pinHash);
};

userSchema.statics.ROLES = ROLES;

module.exports = mongoose.model('User', userSchema);
