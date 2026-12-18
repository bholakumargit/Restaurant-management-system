import Shift from '../models/Shift.js';
import { USER_ROLES } from '../models/User.js';
import { endOfDay, parseDay } from '../utils/shiftTime.js';
import { getOnDutyWorkload } from '../utils/workload.js';

export async function attendanceReport(req, res) {
  const { from, to, role } = req.query;
  const match = {};

  if (from || to) {
    match.startAt = {};
    if (from) {
      const fromDay = parseDay(from);
      if (!fromDay) return res.status(400).json({ error: `Invalid from date: ${from}` });
      match.startAt.$gte = fromDay;
    }
    if (to) {
      const toDay = endOfDay(to);
      if (!toDay) return res.status(400).json({ error: `Invalid to date: ${to}` });
      match.startAt.$lte = toDay;
    }
  }

  if (role && !USER_ROLES.includes(role)) {
    return res.status(400).json({ error: `Invalid role: ${role}` });
  }

  const pipeline = [];
  if (Object.keys(match).length > 0) {
    pipeline.push({ $match: match });
  }

  pipeline.push(
    {
      $group: {
        _id: '$staff',
        totalShifts: { $sum: 1 },
        present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
        absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
        leave: { $sum: { $cond: [{ $eq: ['$status', 'leave'] }, 1, 0] } },
        timesLate: { $sum: { $cond: [{ $gt: ['$lateMinutes', 0] }, 1, 0] } },
        lateMinutes: { $sum: { $ifNull: ['$lateMinutes', 0] } },
        totalWorkedMinutes: { $sum: { $ifNull: ['$workedMinutes', 0] } },
      },
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'staffInfo',
      },
    },
    { $unwind: '$staffInfo' }
  );

  if (role) {
    pipeline.push({ $match: { 'staffInfo.role': role } });
  }

  pipeline.push(
    {
      $project: {
        _id: 0,
        staffId: '$_id',
        name: '$staffInfo.name',
        email: '$staffInfo.email',
        role: '$staffInfo.role',
        totalShifts: 1,
        present: 1,
        absent: 1,
        leave: 1,
        timesLate: 1,
        lateMinutes: 1,
        hoursWorked: { $round: [{ $divide: ['$totalWorkedMinutes', 60] }, 2] },
        attendancePct: {
          $cond: [
            { $gt: ['$totalShifts', 0] },
            { $round: [{ $multiply: [{ $divide: ['$present', '$totalShifts'] }, 100] }, 2] },
            0,
          ],
        },
      },
    },
    { $sort: { role: 1, name: 1 } }
  );

  const report = await Shift.aggregate(pipeline);
  return res.status(200).json({ count: report.length, report });
}

export async function workload(req, res) {
  const data = await getOnDutyWorkload(new Date());
  return res.status(200).json(data);
}
