'use strict';
const mongoose = require('mongoose');
const { jsonOpts } = require('./common');

const STATUSES = ['present', 'half', 'absent', 'leave'];

const attendanceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'],
    },
    status: {
      type: String,
      enum: { values: STATUSES, message: 'Invalid attendance status' },
      required: true,
    },
    checkIn: { type: String, default: '', maxlength: 10 },
    checkOut: { type: String, default: '', maxlength: 10 },
    note: { type: String, default: '', trim: true, maxlength: 200 },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, toJSON: jsonOpts }
);

attendanceSchema.index({ user: 1, date: 1 }, { unique: true });
attendanceSchema.index({ date: 1 });

attendanceSchema.statics.STATUSES = STATUSES;

module.exports = mongoose.model('Attendance', attendanceSchema);
