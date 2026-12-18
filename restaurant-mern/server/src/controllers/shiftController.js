import ATTENDANCE_RULES from '../config/attendance.js';
import Shift, { SHIFT_STATUSES } from '../models/Shift.js';
import User, { USER_ROLES } from '../models/User.js';
import { buildTimes, endOfDay, parseDay } from '../utils/shiftTime.js';
import { getOnDutyWorkload } from '../utils/workload.js';

function computeLateMinutes(startAt, checkInTime) {
  const diffMins = Math.floor((checkInTime.getTime() - startAt.getTime()) / 60000);
  return diffMins > ATTENDANCE_RULES.LATE_GRACE_MINUTES ? diffMins : 0;
}

function computeWorkedMinutes(checkInTime, checkOutTime) {
  if (!checkInTime || !checkOutTime) return 0;
  return Math.max(0, Math.round((checkOutTime.getTime() - checkInTime.getTime()) / 60000));
}

async function findOverlappingShift(staffId, startAt, endAt, excludeShiftId = null) {
  const query = {
    staff: staffId,
    startAt: { $lt: endAt },
    endAt: { $gt: startAt },
  };
  if (excludeShiftId) {
    query._id = { $ne: excludeShiftId };
  }
  return Shift.findOne(query);
}

export async function createShift(req, res) {
  const { staff, date, startTime, endTime, zone, notes } = req.body;

  if (!staff || !date || !startTime || !endTime) {
    return res.status(400).json({ error: 'staff, date, startTime, and endTime are required' });
  }

  const staffUser = await User.findById(staff);
  if (!staffUser) {
    return res.status(404).json({ error: 'Staff user not found' });
  }

  let times;
  try {
    times = buildTimes(date, startTime, endTime);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const overlap = await findOverlappingShift(staffUser._id, times.startAt, times.endAt);
  if (overlap) {
    return res.status(409).json({
      error: `Shift overlaps with an existing shift for ${staffUser.name}`,
    });
  }

  const shift = await Shift.create({
    staff: staffUser._id,
    date: times.date,
    startTime: String(startTime).trim(),
    endTime: String(endTime).trim(),
    startAt: times.startAt,
    endAt: times.endAt,
    zone: zone || 'Main Hall',
    notes: notes || '',
    status: 'scheduled',
    createdBy: req.user._id,
  });

  const populated = await Shift.findById(shift._id).populate('staff', 'name email role zone');
  return res.status(201).json({ shift: populated });
}

export async function bulkCreate(req, res) {
  const entries = req.body?.shifts;
  if (!Array.isArray(entries) || entries.length === 0) {
    return res.status(400).json({ error: 'shifts must be a non-empty array' });
  }

  if (entries.length > 200) {
    return res.status(400).json({ error: 'bulkCreate supports at most 200 shifts per request' });
  }

  const staffIds = [...new Set(entries.map((e) => e?.staff).filter(Boolean))];
  const staffDocs = await User.find({ _id: { $in: staffIds } }).select('_id name');
  const staffMap = new Map(staffDocs.map((u) => [u._id.toString(), u]));

  const toInsert = [];
  const skipped = [];

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i] || {};
    const { staff, date, startTime, endTime, zone, notes } = entry;

    if (!staff || !date || !startTime || !endTime) {
      skipped.push({ index: i, staff, date, reason: 'Missing required fields (staff, date, startTime, endTime)' });
      continue;
    }

    const staffUser = staffMap.get(String(staff));
    if (!staffUser) {
      skipped.push({ index: i, staff, date, reason: 'Staff user not found' });
      continue;
    }

    let times;
    try {
      times = buildTimes(date, startTime, endTime);
    } catch (err) {
      skipped.push({ index: i, staff, date, reason: err.message });
      continue;
    }

    const batchOverlap = toInsert.some(
      (item) =>
        item.staff.toString() === staffUser._id.toString() &&
        item.startAt < times.endAt &&
        item.endAt > times.startAt
    );
    if (batchOverlap) {
      skipped.push({ index: i, staff, date, reason: 'Overlaps with another shift in this batch' });
      continue;
    }

    const dbOverlap = await findOverlappingShift(staffUser._id, times.startAt, times.endAt);
    if (dbOverlap) {
      skipped.push({ index: i, staff, date, reason: 'Overlaps with an existing shift' });
      continue;
    }

    toInsert.push({
      staff: staffUser._id,
      date: times.date,
      startTime: String(startTime).trim(),
      endTime: String(endTime).trim(),
      startAt: times.startAt,
      endAt: times.endAt,
      zone: zone || 'Main Hall',
      notes: notes || '',
      status: 'scheduled',
      createdBy: req.user._id,
    });
  }

  const createdShifts = toInsert.length > 0 ? await Shift.insertMany(toInsert) : [];

  return res.status(201).json({
    created: createdShifts.length,
    skippedCount: skipped.length,
    skipped,
    shifts: createdShifts,
  });
}

export async function listShifts(req, res) {
  const { date, from, to, staff, role, zone, status } = req.query;
  const filter = {};

  if (date) {
    const start = parseDay(date);
    const end = endOfDay(date);
    if (!start || !end) {
      return res.status(400).json({ error: `Invalid date: ${date}` });
    }
    filter.startAt = { $gte: start, $lte: end };
  } else if (from || to) {
    filter.startAt = {};
    if (from) {
      const fromDay = parseDay(from);
      if (!fromDay) return res.status(400).json({ error: `Invalid from date: ${from}` });
      filter.startAt.$gte = fromDay;
    }
    if (to) {
      const toDay = endOfDay(to);
      if (!toDay) return res.status(400).json({ error: `Invalid to date: ${to}` });
      filter.startAt.$lte = toDay;
    }
  }

  if (staff) {
    filter.staff = staff;
  } else if (role) {
    if (!USER_ROLES.includes(role)) {
      return res.status(400).json({ error: `Invalid role: ${role}` });
    }
    const roleUsers = await User.find({ role }).select('_id');
    filter.staff = { $in: roleUsers.map((u) => u._id) };
  }

  if (zone) {
    filter.zone = String(zone).trim();
  }

  if (status) {
    if (!SHIFT_STATUSES.includes(status)) {
      return res.status(400).json({ error: `Invalid shift status: ${status}` });
    }
    filter.status = status;
  }

  const shifts = await Shift.find(filter)
    .populate('staff', 'name email role phone specialty')
    .populate('createdBy', 'name role')
    .sort({ startAt: 1 });

  return res.status(200).json({ count: shifts.length, shifts });
}

export async function updateShift(req, res) {
  const shift = await Shift.findById(req.params.id);
  if (!shift) {
    return res.status(404).json({ error: 'Shift not found' });
  }

  if (shift.status !== 'scheduled' || shift.checkIn) {
    return res.status(400).json({
      error: 'Only scheduled shifts with no check-in can be updated',
    });
  }

  const nextDate = req.body.date !== undefined ? req.body.date : shift.date;
  const nextStartTime = req.body.startTime !== undefined ? req.body.startTime : shift.startTime;
  const nextEndTime = req.body.endTime !== undefined ? req.body.endTime : shift.endTime;

  let times;
  try {
    times = buildTimes(nextDate, nextStartTime, nextEndTime);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const overlap = await findOverlappingShift(shift.staff, times.startAt, times.endAt, shift._id);
  if (overlap) {
    return res.status(409).json({ error: 'Updated shift overlaps with an existing shift' });
  }

  shift.date = times.date;
  shift.startTime = String(nextStartTime).trim();
  shift.endTime = String(nextEndTime).trim();
  shift.startAt = times.startAt;
  shift.endAt = times.endAt;
  if (req.body.zone !== undefined) shift.zone = req.body.zone;
  if (req.body.notes !== undefined) shift.notes = req.body.notes;

  await shift.save();
  const populated = await Shift.findById(shift._id).populate('staff', 'name email role');
  return res.status(200).json({ shift: populated });
}

export async function removeShift(req, res) {
  const shift = await Shift.findById(req.params.id);
  if (!shift) {
    return res.status(404).json({ error: 'Shift not found' });
  }

  if (shift.status !== 'scheduled' || shift.checkIn) {
    return res.status(400).json({
      error: 'Only scheduled shifts with no check-in can be removed',
    });
  }

  await Shift.deleteOne({ _id: shift._id });
  return res.status(200).json({ message: 'Shift removed successfully' });
}

export async function setStatus(req, res) {
  const { status, notes } = req.body;
  if (status !== 'absent' && status !== 'leave') {
    return res.status(400).json({ error: 'status must be either "absent" or "leave"' });
  }

  const shift = await Shift.findById(req.params.id);
  if (!shift) {
    return res.status(404).json({ error: 'Shift not found' });
  }

  if (shift.checkIn) {
    return res.status(400).json({
      error: 'Cannot mark a checked-in shift as absent or leave; use attendance correction instead',
    });
  }

  shift.status = status;
  if (notes !== undefined) shift.notes = String(notes).trim();
  await shift.save();

  const populated = await Shift.findById(shift._id).populate('staff', 'name email role');
  return res.status(200).json({ shift: populated });
}

export async function correctAttendance(req, res) {
  const shift = await Shift.findById(req.params.id);
  if (!shift) {
    return res.status(404).json({ error: 'Shift not found' });
  }

  const { status, checkIn, checkOut, notes } = req.body;

  if (status !== undefined) {
    if (!SHIFT_STATUSES.includes(status)) {
      return res.status(400).json({ error: `Invalid status: ${status}` });
    }
    shift.status = status;
  }

  if (checkIn !== undefined) {
    shift.checkIn = checkIn ? new Date(checkIn) : null;
  }
  if (checkOut !== undefined) {
    shift.checkOut = checkOut ? new Date(checkOut) : null;
  }
  if (notes !== undefined) {
    shift.notes = String(notes).trim();
  }

  if (shift.checkIn && shift.checkOut && shift.checkOut < shift.checkIn) {
    return res.status(400).json({ error: 'checkOut cannot be earlier than checkIn' });
  }

  shift.lateMinutes = shift.checkIn ? computeLateMinutes(shift.startAt, shift.checkIn) : 0;
  shift.workedMinutes =
    shift.checkIn && shift.checkOut ? computeWorkedMinutes(shift.checkIn, shift.checkOut) : 0;
  shift.autoClosed = false;

  await shift.save();
  const populated = await Shift.findById(shift._id).populate('staff', 'name email role');
  return res.status(200).json({ shift: populated });
}

export async function onDuty(req, res) {
  const now = new Date();
  const [workload, notArrivedShifts] = await Promise.all([
    getOnDutyWorkload(now),
    Shift.find({
      status: 'scheduled',
      checkIn: null,
      startAt: { $lte: now },
      endAt: { $gte: now },
    })
      .populate('staff', 'name email role phone specialty')
      .sort({ startAt: 1 }),
  ]);

  return res.status(200).json({
    byRole: workload.byRole,
    onDuty: workload.onDuty,
    suggestedChef: workload.suggestedChef,
    notArrived: notArrivedShifts,
  });
}

export async function mine(req, res) {
  const { from, to, status } = req.query;
  const filter = { staff: req.user._id };

  if (from || to) {
    filter.startAt = {};
    if (from) {
      const fromDay = parseDay(from);
      if (!fromDay) return res.status(400).json({ error: `Invalid from date: ${from}` });
      filter.startAt.$gte = fromDay;
    }
    if (to) {
      const toDay = endOfDay(to);
      if (!toDay) return res.status(400).json({ error: `Invalid to date: ${to}` });
      filter.startAt.$lte = toDay;
    }
  }

  if (status) {
    if (!SHIFT_STATUSES.includes(status)) {
      return res.status(400).json({ error: `Invalid status: ${status}` });
    }
    filter.status = status;
  }

  const shifts = await Shift.find(filter).sort({ startAt: -1 });
  return res.status(200).json({ count: shifts.length, shifts });
}

export async function mineToday(req, res) {
  const now = new Date();
  const start = parseDay(now);
  const end = endOfDay(now);

  const shifts = await Shift.find({
    staff: req.user._id,
    startAt: { $gte: start, $lte: end },
  }).sort({ startAt: 1 });

  const earlyMs = ATTENDANCE_RULES.CHECKIN_EARLY_MINUTES * 60 * 1000;

  const enriched = shifts.map((shift) => {
    const obj = shift.toObject();
    const canCheckIn =
      shift.status === 'scheduled' &&
      !shift.checkIn &&
      now.getTime() >= shift.startAt.getTime() - earlyMs &&
      now.getTime() < shift.endAt.getTime();
    const canCheckOut =
      shift.status === 'present' && Boolean(shift.checkIn) && !shift.checkOut;

    return {
      ...obj,
      canCheckIn,
      canCheckOut,
    };
  });

  return res.status(200).json({ shifts: enriched });
}

export async function checkIn(req, res) {
  const now = new Date();
  const earlyWindowLimit = new Date(
    now.getTime() + ATTENDANCE_RULES.CHECKIN_EARLY_MINUTES * 60 * 1000
  );

  const shift = await Shift.findOneAndUpdate(
    {
      _id: req.params.id,
      staff: req.user._id,
      status: 'scheduled',
      checkIn: null,
      startAt: { $lte: earlyWindowLimit },
      endAt: { $gt: now },
    },
    {
      $set: {
        status: 'present',
        checkIn: now,
      },
    },
    { new: true }
  );

  if (!shift) {
    const existing = await Shift.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Shift not found' });
    }
    if (!existing.staff.equals(req.user._id)) {
      return res.status(403).json({ error: 'Forbidden: you can only check in to your own shift' });
    }
    if (existing.checkIn || existing.status !== 'scheduled') {
      return res.status(409).json({ error: `Cannot check in; shift status is "${existing.status}"` });
    }
    if (now < new Date(existing.startAt.getTime() - ATTENDANCE_RULES.CHECKIN_EARLY_MINUTES * 60000)) {
      return res.status(400).json({
        error: `Check-in opens ${ATTENDANCE_RULES.CHECKIN_EARLY_MINUTES} minutes before shift start`,
      });
    }
    return res.status(400).json({ error: 'Shift has already ended' });
  }

  shift.lateMinutes = computeLateMinutes(shift.startAt, now);
  await shift.save();

  return res.status(200).json({ shift });
}

export async function checkOut(req, res) {
  const now = new Date();

  const shift = await Shift.findOneAndUpdate(
    {
      _id: req.params.id,
      staff: req.user._id,
      status: 'present',
      checkIn: { $ne: null },
      checkOut: null,
    },
    {
      $set: {
        checkOut: now,
        autoClosed: false,
      },
    },
    { new: true }
  );

  if (!shift) {
    const existing = await Shift.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Shift not found' });
    }
    if (!existing.staff.equals(req.user._id)) {
      return res.status(403).json({ error: 'Forbidden: you can only check out of your own shift' });
    }
    if (!existing.checkIn) {
      return res.status(400).json({ error: 'Cannot check out before checking in' });
    }
    return res.status(409).json({ error: 'Already checked out of this shift' });
  }

  shift.workedMinutes = computeWorkedMinutes(shift.checkIn, now);
  await shift.save();

  return res.status(200).json({ shift });
}
