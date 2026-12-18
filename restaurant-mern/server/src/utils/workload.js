import Order from '../models/Order.js';
import Shift from '../models/Shift.js';
import Table from '../models/Table.js';
import { endOfDay, parseDay } from './shiftTime.js';

/**
 * Computes current workload for all on-duty staff (present shift with no checkOut).
 */
export async function getOnDutyWorkload(referenceDate = new Date()) {
  const todayStart = parseDay(referenceDate);
  const todayEnd = endOfDay(referenceDate);

  const activeShifts = await Shift.find({
    status: 'present',
    checkOut: null,
  })
    .populate('staff', 'name email role specialty phone isActive')
    .sort({ startAt: 1 });

  const onDutyShifts = activeShifts.filter((s) => s.staff && s.staff.isActive !== false);

  const chefIds = [];
  const waiterIds = [];
  for (const s of onDutyShifts) {
    if (s.staff.role === 'chef') chefIds.push(s.staff._id);
    if (s.staff.role === 'waiter') waiterIds.push(s.staff._id);
  }

  const [openOrders, completedItemsToday, occupiedTables, waiterOrdersToday] = await Promise.all([
    chefIds.length > 0
      ? Order.find({ status: 'open', 'items.chef': { $in: chefIds } })
      : Promise.resolve([]),
    chefIds.length > 0
      ? Order.aggregate([
          { $unwind: '$items' },
          {
            $match: {
              'items.chef': { $in: chefIds },
              'items.readyAt': { $gte: todayStart, $lte: todayEnd },
            },
          },
          {
            $project: {
              chef: '$items.chef',
              prepMs: {
                $cond: [
                  {
                    $and: [
                      { $ne: ['$items.startedAt', null] },
                      { $ne: ['$items.readyAt', null] },
                    ],
                  },
                  { $subtract: ['$items.readyAt', '$items.startedAt'] },
                  null,
                ],
              },
            },
          },
        ])
      : Promise.resolve([]),
    waiterIds.length > 0
      ? Table.find({ assignedWaiter: { $in: waiterIds }, status: 'occupied' })
      : Promise.resolve([]),
    waiterIds.length > 0
      ? Order.aggregate([
          {
            $match: {
              waiter: { $in: waiterIds },
              seatedAt: { $gte: todayStart, $lte: todayEnd },
            },
          },
          { $group: { _id: '$waiter', count: { $sum: 1 } } },
        ])
      : Promise.resolve([]),
  ]);

  const chefStats = new Map();
  for (const id of chefIds) {
    chefStats.set(id.toString(), { load: 0, completedToday: 0, prepTotalMs: 0, prepCount: 0 });
  }

  for (const order of openOrders) {
    for (const item of order.items) {
      if (!item.chef) continue;
      if (item.status !== 'pending' && item.status !== 'preparing') continue;
      const entry = chefStats.get(item.chef.toString());
      if (entry) entry.load += 1;
    }
  }

  for (const row of completedItemsToday) {
    const entry = chefStats.get(row.chef.toString());
    if (!entry) continue;
    entry.completedToday += 1;
    if (typeof row.prepMs === 'number' && row.prepMs >= 0) {
      entry.prepTotalMs += row.prepMs;
      entry.prepCount += 1;
    }
  }

  const waiterTableCounts = new Map();
  for (const table of occupiedTables) {
    const key = table.assignedWaiter?.toString();
    if (!key) continue;
    waiterTableCounts.set(key, (waiterTableCounts.get(key) || 0) + 1);
  }

  const waiterOrderCounts = new Map(
    waiterOrdersToday.map((r) => [r._id.toString(), r.count])
  );

  const byRole = {};
  const all = [];

  for (const shift of onDutyShifts) {
    const staff = shift.staff;
    const idStr = staff._id.toString();

    const base = {
      shiftId: shift._id,
      staffId: staff._id,
      name: staff.name,
      email: staff.email,
      role: staff.role,
      specialty: staff.specialty,
      zone: shift.zone,
      checkIn: shift.checkIn,
      startAt: shift.startAt,
      endAt: shift.endAt,
    };

    if (staff.role === 'chef') {
      const stats = chefStats.get(idStr) || {
        load: 0,
        completedToday: 0,
        prepTotalMs: 0,
        prepCount: 0,
      };
      base.load = stats.load;
      base.completedToday = stats.completedToday;
      base.avgPrepMins =
        stats.prepCount > 0
          ? Math.round((stats.prepTotalMs / stats.prepCount / 60000) * 10) / 10
          : 0;
    } else if (staff.role === 'waiter') {
      base.activeTables = waiterTableCounts.get(idStr) || 0;
      base.ordersToday = waiterOrderCounts.get(idStr) || 0;
    }

    if (!byRole[staff.role]) {
      byRole[staff.role] = [];
    }
    byRole[staff.role].push(base);
    all.push(base);
  }

  if (byRole.chef) {
    byRole.chef.sort(
      (a, b) => a.load - b.load || a.completedToday - b.completedToday || a.name.localeCompare(b.name)
    );
  }

  if (byRole.waiter) {
    byRole.waiter.sort(
      (a, b) =>
        a.activeTables - b.activeTables ||
        a.ordersToday - b.ordersToday ||
        a.name.localeCompare(b.name)
    );
  }

  const suggestedChef = byRole.chef && byRole.chef.length > 0 ? byRole.chef[0] : null;

  return {
    onDuty: all,
    byRole,
    suggestedChef,
  };
}
