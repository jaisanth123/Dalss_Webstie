'use strict';
const express = require('express');
const { Attendance, User } = require('../models');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireBody, isId, str } = require('../middleware/validate');
const { asyncHandler, badRequest, notFound } = require('../utils/errors');
const { istDayString } = require('../utils/ist');

const router = express.Router();
router.use(requireAuth, requireRole('manager'));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// GET /api/attendance?date=YYYY-MM-DD
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const date = req.query.date ? String(req.query.date).trim() : istDayString();
    if (!DATE_RE.test(date)) throw badRequest('Date must be YYYY-MM-DD', 'date');

    const [staff, records] = await Promise.all([
      User.find({ active: true, role: 'cook', name: { $ne: 'Cooks' } }).sort({ name: 1 }).lean(),
      Attendance.find({ date }).lean(),
    ]);

    const byUser = new Map(records.map((r) => [String(r.user), r]));
    const rows = staff.map((u) => {
      const rec = byUser.get(String(u._id));
      return {
        user: { _id: u._id, name: u.name, role: u.role, color: u.color },
        status: rec?.status || '',
        checkIn: rec?.checkIn || '',
        checkOut: rec?.checkOut || '',
        note: rec?.note || '',
        updatedAt: rec?.updatedAt || null,
      };
    });

    const summary = { total: staff.length, present: 0, half: 0, absent: 0, leave: 0, unmarked: 0 };
    for (const r of rows) {
      if (r.status && summary[r.status] !== undefined) summary[r.status]++;
      else summary.unmarked++;
    }

    res.json({ date, summary, rows });
  })
);

// PUT /api/attendance { userId, date, status, checkIn, checkOut, note }
router.put(
  '/',
  requireBody,
  asyncHandler(async (req, res) => {
    const userId = req.body.userId;
    if (!isId(userId)) throw badRequest('Valid staff member is required', 'userId');
    const date = req.body.date ? String(req.body.date).trim() : istDayString();
    if (!DATE_RE.test(date)) throw badRequest('Date must be YYYY-MM-DD', 'date');
    const status = str(req.body.status, 'status', { required: true, oneOf: Attendance.STATUSES });
    const checkIn = str(req.body.checkIn, 'checkIn', { max: 10 }) || '';
    const checkOut = str(req.body.checkOut, 'checkOut', { max: 10 }) || '';
    const note = str(req.body.note, 'note', { max: 200 }) || '';

    const staffExists = await User.exists({ _id: userId, active: true });
    if (!staffExists) throw notFound('Staff member not found');

    const record = await Attendance.findOneAndUpdate(
      { user: userId, date },
      { $set: { status, checkIn, checkOut, note, markedBy: req.user._id } },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );

    res.json(record);
  })
);

module.exports = router;
