import FORECAST_CONFIG from '../config/forecast.js';
import Bill from '../models/Bill.js';
import MenuItem from '../models/MenuItem.js';
import Order from '../models/Order.js';
import Shift from '../models/Shift.js';
import Table from '../models/Table.js';
import User from '../models/User.js';
import calculateBill from '../utils/billing.js';
import {
  addDaysStr,
  buildHeatmap,
  formatLocalDate,
  getCellKey,
  loadHistory,
  occupancy,
  predictDay,
  round2,
} from '../utils/trafficData.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function getTz() {
  return process.env.TZ || 'Asia/Kolkata';
}

function makeDayStart(dateStr) {
  return new Date(`${dateStr}T00:00:00.000+05:30`);
}

function makeDayEnd(dateStr) {
  return new Date(`${dateStr}T23:59:59.999+05:30`);
}

function parseDateRange(reqQuery, defaultDays = 30) {
  const tz = getTz();
  const todayStr = formatLocalDate(new Date(), tz);
  const toStr = reqQuery.to ? String(reqQuery.to).slice(0, 10) : todayStr;
  const fromStr = reqQuery.from
    ? String(reqQuery.from).slice(0, 10)
    : addDaysStr(toStr, -(defaultDays - 1));

  const start = makeDayStart(fromStr);
  const end = makeDayEnd(toStr);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return { error: 'Invalid from/to date range' };
  }

  const daysCount = Math.max(1, Math.round((end.getTime() - start.getTime()) / MS_PER_DAY));
  return { fromStr, toStr, start, end, daysCount, tz };
}

function pctChange(current, previous) {
  if (!previous) return current > 0 ? 100 : 0;
  return round2(((current - previous) / previous) * 100);
}

async function getOverviewPeriodStats(start, end, totalTables) {
  const [paidBills, settledOrders] = await Promise.all([
    Bill.find({ paymentStatus: 'paid', paidAt: { $gte: start, $lte: end } }),
    Order.find({ status: 'settled', settledAt: { $gte: start, $lte: end } }),
  ]);

  let revenuePaise = 0;
  let foodRevPaise = 0;
  let bevRevPaise = 0;
  const paymentMethods = { cash: 0, card: 0, upi: 0, other: 0 };

  for (const bill of paidBills) {
    const totalP = Math.round((bill.total || 0) * 100);
    revenuePaise += totalP;
    foodRevPaise += Math.round((bill.taxableFood || 0) * 100);
    bevRevPaise += Math.round((bill.taxableBeverage || 0) * 100);
    const method = paymentMethods[bill.paymentMethod] !== undefined ? bill.paymentMethod : 'other';
    paymentMethods[method] = round2(paymentMethods[method] + totalP / 100);
  }

  let guests = 0;
  let stayTotalMins = 0;
  let stayCount = 0;

  for (const order of settledOrders) {
    guests += order.partySize || 0;
    if (order.seatedAt && order.settledAt && order.settledAt >= order.seatedAt) {
      stayTotalMins += (order.settledAt.getTime() - order.seatedAt.getTime()) / 60000;
      stayCount += 1;
    }
  }

  const revenue = revenuePaise / 100;
  const bills = paidBills.length;
  const avgBill = bills > 0 ? round2(revenue / bills) : 0;
  const spendPerGuest = guests > 0 ? round2(revenue / guests) : 0;
  const avgStayMins = stayCount > 0 ? round2(stayTotalMins / stayCount) : 0;

  const foodRevenue = foodRevPaise / 100;
  const beverageRevenue = bevRevPaise / 100;
  const taxableSum = foodRevenue + beverageRevenue;

  const periodDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / MS_PER_DAY));
  const tableTurnsPerDay =
    totalTables > 0 ? round2(settledOrders.length / periodDays / totalTables) : 0;

  return {
    revenue,
    bills,
    avgBill,
    guests,
    spendPerGuest,
    avgStayMins,
    foodVsBeverage: {
      foodRevenue,
      beverageRevenue,
      foodPct: taxableSum > 0 ? round2((foodRevenue / taxableSum) * 100) : 0,
      beveragePct: taxableSum > 0 ? round2((beverageRevenue / taxableSum) * 100) : 0,
    },
    tableTurnsPerDay,
    paymentMethods,
  };
}

export async function live(req, res) {
  const now = new Date();
  const tz = getTz();
  const todayStr = formatLocalDate(now, tz);
  const todayStart = makeDayStart(todayStr);
  const todayEnd = makeDayEnd(todayStr);

  const [tables, activeOrders, todayPaidBills, todayOrders] = await Promise.all([
    Table.find(),
    Order.find({ status: { $in: ['open', 'billed'] } }),
    Bill.find({ paymentStatus: 'paid', paidAt: { $gte: todayStart, $lte: todayEnd } }),
    Order.find({ status: { $ne: 'cancelled' }, seatedAt: { $gte: todayStart, $lte: todayEnd } }),
  ]);

  const tableCounts = {
    total: tables.length,
    available: 0,
    occupied: 0,
    dirty: 0,
    cleaning: 0,
    reserved: 0,
  };

  const byZone = {};
  const cleaningWait = [];

  for (const t of tables) {
    if (tableCounts[t.status] !== undefined) {
      tableCounts[t.status] += 1;
    }

    const zone = t.zone || 'Main Hall';
    if (!byZone[zone]) {
      byZone[zone] = {
        total: 0,
        available: 0,
        occupied: 0,
        dirty: 0,
        cleaning: 0,
        reserved: 0,
      };
    }
    byZone[zone].total += 1;
    if (byZone[zone][t.status] !== undefined) {
      byZone[zone][t.status] += 1;
    }

    if (t.status === 'dirty' || t.status === 'cleaning') {
      const changedAt = t.statusChangedAt || t.updatedAt || now;
      cleaningWait.push({
        tableId: t._id,
        tableNumber: t.tableNumber,
        zone,
        status: t.status,
        waitMins: Math.max(0, Math.round((now.getTime() - changedAt.getTime()) / 60000)),
      });
    }
  }

  tableCounts.occupancyPct =
    tableCounts.total > 0 ? round2((tableCounts.occupied / tableCounts.total) * 100) : 0;

  let inHouseGuests = 0;
  let liveRevenuePaise = 0;
  const kitchenQueue = { pending: 0, preparing: 0, ready: 0 };

  for (const order of activeOrders) {
    inHouseGuests += order.partySize || 0;
    const calc = calculateBill(order.items);
    liveRevenuePaise += Math.round(calc.total * 100);

    if (order.status === 'open') {
      for (const item of order.items) {
        if (kitchenQueue[item.status] !== undefined) {
          kitchenQueue[item.status] += 1;
        }
      }
    }
  }

  const todayRevenuePaise = todayPaidBills.reduce(
    (sum, b) => sum + Math.round((b.total || 0) * 100),
    0
  );
  const todayGuests = todayOrders.reduce((sum, o) => sum + (o.partySize || 0), 0);

  return res.status(200).json({
    timestamp: now.toISOString(),
    tables: tableCounts,
    byZone,
    inHouse: {
      orders: activeOrders.length,
      guests: inHouseGuests,
      liveRevenue: liveRevenuePaise / 100,
    },
    cleaningWait,
    kitchenQueue,
    today: {
      revenue: todayRevenuePaise / 100,
      guests: todayGuests,
      paidBills: todayPaidBills.length,
    },
  });
}

export async function overview(req, res) {
  const parsed = parseDateRange(req.query, 30);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const { fromStr, toStr, start, end, daysCount } = parsed;
  const prevToStr = addDaysStr(fromStr, -1);
  const prevFromStr = addDaysStr(prevToStr, -(daysCount - 1));
  const prevStart = makeDayStart(prevFromStr);
  const prevEnd = makeDayEnd(prevToStr);

  const totalTables = await Table.countDocuments();
  const [current, previous] = await Promise.all([
    getOverviewPeriodStats(start, end, totalTables),
    getOverviewPeriodStats(prevStart, prevEnd, totalTables),
  ]);

  return res.status(200).json({
    period: { from: fromStr, to: toStr, days: daysCount },
    previousPeriod: { from: prevFromStr, to: prevToStr, days: daysCount },
    ...current,
    previous,
    changes: {
      revenuePct: pctChange(current.revenue, previous.revenue),
      billsPct: pctChange(current.bills, previous.bills),
      avgBillPct: pctChange(current.avgBill, previous.avgBill),
      guestsPct: pctChange(current.guests, previous.guests),
      spendPerGuestPct: pctChange(current.spendPerGuest, previous.spendPerGuest),
    },
  });
}

export async function revenueTrend(req, res) {
  const parsed = parseDateRange(req.query, 30);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const groupBy = ['day', 'week', 'month'].includes(req.query.groupBy)
    ? req.query.groupBy
    : 'day';
  const { fromStr, toStr, start, end, tz } = parsed;

  let format = '%Y-%m-%d';
  if (groupBy === 'week') format = '%Y-W%V';
  if (groupBy === 'month') format = '%Y-%m';

  const rows = await Bill.aggregate([
    {
      $match: {
        paymentStatus: 'paid',
        paidAt: { $gte: start, $lte: end },
      },
    },
    {
      $group: {
        _id: {
          $dateToString: {
            format,
            date: '$paidAt',
            timezone: tz,
          },
        },
        revenue: { $sum: '$total' },
        bills: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  if (groupBy !== 'day') {
    return res.status(200).json({
      groupBy,
      from: fromStr,
      to: toStr,
      series: rows.map((r) => ({
        period: r._id,
        revenue: round2(r.revenue),
        bills: r.bills,
      })),
    });
  }

  const map = new Map(rows.map((r) => [r._id, r]));
  const series = [];
  let cursor = fromStr;
  while (cursor <= toStr) {
    const entry = map.get(cursor);
    series.push({
      period: cursor,
      revenue: entry ? round2(entry.revenue) : 0,
      bills: entry ? entry.bills : 0,
    });
    cursor = addDaysStr(cursor, 1);
  }

  return res.status(200).json({
    groupBy,
    from: fromStr,
    to: toStr,
    series,
  });
}

export async function heatmap(req, res) {
  const parsed = parseDateRange(req.query, 84);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const { fromStr, toStr, start, end, tz } = parsed;
  const { cells, openDates } = await loadHistory({ startDate: start, endDate: end, timeZone: tz });
  const result = buildHeatmap(cells, openDates);

  return res.status(200).json({
    from: fromStr,
    to: toStr,
    openDays: openDates.size,
    ...result,
  });
}

export async function peakHours(req, res) {
  const parsed = parseDateRange(req.query, 84);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const { fromStr, toStr, start, end, tz } = parsed;
  const { cells, openDates } = await loadHistory({ startDate: start, endDate: end, timeZone: tz });
  const { grid } = buildHeatmap(cells, openDates);

  const allSlots = [];
  const operatingSlots = [];
  const busiestDays = [];

  for (const dayRow of grid) {
    let dayOrders = 0;
    let dayGuests = 0;

    for (const h of dayRow.hours) {
      dayOrders += h.avgOrders;
      dayGuests += h.avgGuests;
      const slot = {
        weekday: dayRow.weekday,
        weekdayName: dayRow.weekdayName,
        hour: h.hour,
        avgOrders: h.avgOrders,
        avgGuests: h.avgGuests,
      };
      allSlots.push(slot);

      if (
        h.hour >= FORECAST_CONFIG.OPERATING_START_HOUR &&
        h.hour <= FORECAST_CONFIG.OPERATING_END_HOUR
      ) {
        operatingSlots.push(slot);
      }
    }

    busiestDays.push({
      weekday: dayRow.weekday,
      weekdayName: dayRow.weekdayName,
      openDays: dayRow.openDays,
      avgOrders: round2(dayOrders),
      avgGuests: round2(dayGuests),
    });
  }

  const topSlots = [...allSlots]
    .sort((a, b) => b.avgOrders - a.avgOrders || b.avgGuests - a.avgGuests)
    .slice(0, 5);

  const quietestSlots = [...operatingSlots]
    .sort((a, b) => a.avgOrders - b.avgOrders || a.avgGuests - b.avgGuests)
    .slice(0, 5);

  busiestDays.sort((a, b) => b.avgOrders - a.avgOrders);

  return res.status(200).json({
    from: fromStr,
    to: toStr,
    operatingHours: {
      start: FORECAST_CONFIG.OPERATING_START_HOUR,
      end: FORECAST_CONFIG.OPERATING_END_HOUR,
    },
    topSlots,
    busiestDays,
    quietestSlots,
  });
}

export async function topDishes(req, res) {
  const parsed = parseDateRange(req.query, 30);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const sortBy = req.query.sortBy === 'revenue' ? 'revenue' : 'units';
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const { fromStr, toStr, start, end } = parsed;

  const [salesRows, activeMenu] = await Promise.all([
    Order.aggregate([
      {
        $match: {
          status: { $in: ['open', 'billed', 'settled'] },
          seatedAt: { $gte: start, $lte: end },
        },
      },
      { $unwind: '$items' },
      { $match: { 'items.status': { $ne: 'cancelled' } } },
      {
        $group: {
          _id: '$items.menuItem',
          name: { $first: '$items.name' },
          category: { $first: '$items.category' },
          units: { $sum: '$items.quantity' },
          revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } },
        },
      },
    ]),
    MenuItem.find({ isArchived: { $ne: true } }).select('name category subCategory basePrice'),
  ]);

  const salesMap = new Map(salesRows.map((r) => [r._id.toString(), r]));
  const sold = salesRows.map((r) => ({
    menuItemId: r._id,
    name: r.name,
    category: r.category,
    units: r.units,
    revenue: round2(r.revenue),
  }));

  sold.sort((a, b) => (sortBy === 'revenue' ? b.revenue - a.revenue : b.units - a.units));

  const top = sold.slice(0, limit);
  const slowest = [...sold].reverse().slice(0, limit);

  const neverSold = activeMenu
    .filter((m) => !salesMap.has(m._id.toString()))
    .map((m) => ({
      menuItemId: m._id,
      name: m.name,
      category: m.category,
      subCategory: m.subCategory,
      basePrice: m.basePrice,
    }));

  return res.status(200).json({
    from: fromStr,
    to: toStr,
    sortBy,
    top,
    slowest,
    neverSold,
  });
}

export async function seasonal(req, res) {
  const seasonalItems = await MenuItem.find({
    isSeasonal: true,
    isArchived: { $ne: true },
  }).sort({ seasonStart: -1, name: 1 });

  const now = new Date();
  const dishes = [];

  for (const item of seasonalItems) {
    if (!item.seasonStart || !item.seasonEnd) continue;

    const effectiveEnd = item.seasonEnd < now ? item.seasonEnd : now;
    const windowMs = Math.max(MS_PER_DAY, effectiveEnd.getTime() - item.seasonStart.getTime());
    const windowDays = Math.max(1, Math.round(windowMs / MS_PER_DAY));

    const beforeEnd = new Date(item.seasonStart.getTime() - 1);
    const beforeStart = new Date(item.seasonStart.getTime() - windowMs);

    const [ordersInSeason, ordersBeforeSeason] = await Promise.all([
      Order.find({
        status: { $ne: 'cancelled' },
        seatedAt: { $gte: item.seasonStart, $lte: effectiveEnd },
      }).select('items'),
      Order.countDocuments({
        status: { $ne: 'cancelled' },
        seatedAt: { $gte: beforeStart, $lte: beforeEnd },
      }),
    ]);

    let units = 0;
    let revenuePaise = 0;
    let ordersWithDish = 0;
    let discountGivenPaise = 0;

    for (const ord of ordersInSeason) {
      let hasThisDish = false;
      for (const line of ord.items) {
        if (line.status === 'cancelled') continue;
        if (line.menuItem && line.menuItem.toString() === item._id.toString()) {
          hasThisDish = true;
          units += line.quantity;
          revenuePaise += Math.round(line.price * 100) * line.quantity;
          const unitDiscountPaise = Math.max(
            0,
            Math.round((item.basePrice - line.price) * 100)
          );
          discountGivenPaise += unitDiscountPaise * line.quantity;
        }
      }
      if (hasThisDish) ordersWithDish += 1;
    }

    const totalOrdersInSeason = ordersInSeason.length;
    const shareOfOrders =
      totalOrdersInSeason > 0 ? round2((ordersWithDish / totalOrdersInSeason) * 100) : 0;

    const ordersPerDayInSeason = round2(totalOrdersInSeason / windowDays);
    const ordersPerDayBeforeSeason = round2(ordersBeforeSeason / windowDays);
    const trafficLiftPct = pctChange(ordersPerDayInSeason, ordersPerDayBeforeSeason);
    const enoughData = windowDays >= 7 && totalOrdersInSeason >= 5;

    dishes.push({
      menuItemId: item._id,
      name: item.name,
      category: item.category,
      basePrice: item.basePrice,
      seasonalPrice: item.seasonalPrice,
      seasonStart: item.seasonStart,
      seasonEnd: item.seasonEnd,
      isInSeason: item.isInSeason,
      units,
      revenue: revenuePaise / 100,
      shareOfOrders,
      ordersPerDayInSeason,
      ordersPerDayBeforeSeason,
      trafficLiftPct,
      discountGiven: discountGivenPaise / 100,
      enoughData,
      caution: enoughData
        ? 'Traffic lift is observational and may reflect weekend mix or external factors.'
        : 'Insufficient sample size in this seasonal window; interpret lift with caution.',
    });
  }

  return res.status(200).json({ count: dishes.length, dishes });
}

function classifyTrafficLevel(expectedOrders, peakOrders) {
  if (peakOrders <= 0 || expectedOrders <= 0) return 'quiet';
  const ratio = expectedOrders / peakOrders;
  if (ratio >= 0.75) return 'peak';
  if (ratio >= 0.5) return 'busy';
  if (ratio >= 0.25) return 'moderate';
  return 'quiet';
}

export async function forecast(req, res) {
  const tz = getTz();
  const todayStr = formatLocalDate(new Date(), tz);
  const startDateStr = req.query.date ? String(req.query.date).slice(0, 10) : todayStr;
  const days = Math.min(7, Math.max(1, Number.parseInt(req.query.days, 10) || 1));
  const weeks = Math.min(26, Math.max(1, Number.parseInt(req.query.weeks, 10) || FORECAST_CONFIG.WEEKS_DEFAULT));

  const historyStartStr = addDaysStr(startDateStr, -(weeks * 7 + 14));
  const historyEndStr = addDaysStr(startDateStr, -1);

  const [{ cells, openDates }, settledOrders, waiterUsers, seasonalItems] = await Promise.all([
    loadHistory({
      startDate: makeDayStart(historyStartStr),
      endDate: makeDayEnd(historyEndStr),
      timeZone: tz,
    }),
    Order.find({
      status: 'settled',
      seatedAt: { $gte: makeDayStart(historyStartStr), $lte: makeDayEnd(historyEndStr) },
      settledAt: { $ne: null },
    }).select('seatedAt settledAt'),
    User.find({ role: 'waiter', isActive: true }).select('_id'),
    MenuItem.find({ isSeasonal: true, isArchived: { $ne: true } }).select(
      'name category basePrice seasonalPrice seasonStart seasonEnd'
    ),
  ]);

  let dwellTotal = 0;
  let dwellCount = 0;
  for (const o of settledOrders) {
    if (o.settledAt > o.seatedAt) {
      dwellTotal += (o.settledAt.getTime() - o.seatedAt.getTime()) / 60000;
      dwellCount += 1;
    }
  }
  const avgDwellMins =
    dwellCount > 0 ? Math.round(dwellTotal / dwellCount) : FORECAST_CONFIG.DEFAULT_DWELL_MINS;

  const { maxAvgOrders } = buildHeatmap(cells, openDates);
  const waiterIds = waiterUsers.map((u) => u._id);

  const forecastEndStr = addDaysStr(startDateStr, days - 1);
  const waiterShifts = await Shift.find({
    staff: { $in: waiterIds },
    status: { $in: ['scheduled', 'present'] },
    startAt: { $lte: makeDayEnd(forecastEndStr) },
    endAt: { $gte: makeDayStart(startDateStr) },
  }).select('staff startAt endAt');

  const daysOutput = [];

  for (let d = 0; d < days; d += 1) {
    const targetDateStr = addDaysStr(startDateStr, d);
    const pred = predictDay({
      targetDateStr,
      cells,
      openDates,
      weeks,
      decay: FORECAST_CONFIG.DECAY,
    });
    const tablesInUseByHour = occupancy(pred.hourly, avgDwellMins);

    const dayStart = makeDayStart(targetDateStr);
    const dayEnd = makeDayEnd(targetDateStr);

    const staffingAlerts = [];
    const hourly = pred.hourly.map((slot) => {
      const hourStart = new Date(dayStart.getTime() + slot.hour * 3600000);
      const hourEnd = new Date(hourStart.getTime() + 3600000);

      const expectedTablesInUse = tablesInUseByHour[slot.hour] || 0;
      const waitersNeeded = Math.ceil(
        expectedTablesInUse / FORECAST_CONFIG.TABLES_PER_WAITER
      );

      const scheduledWaiters = waiterShifts.filter(
        (s) => s.startAt < hourEnd && s.endAt > hourStart
      ).length;

      if (waitersNeeded > scheduledWaiters) {
        staffingAlerts.push({
          hour: slot.hour,
          waitersNeeded,
          scheduledWaiters,
          deficit: waitersNeeded - scheduledWaiters,
        });
      }

      return {
        hour: slot.hour,
        expectedOrders: slot.expectedOrders,
        expectedGuests: slot.expectedGuests,
        level: classifyTrafficLevel(slot.expectedOrders, maxAvgOrders),
        expectedTablesInUse,
        waitersNeeded,
        scheduledWaiters,
      };
    });

    const confidence =
      pred.samples >= 6 ? 'high' : pred.samples >= 3 ? 'medium' : 'low';

    const seasonalDishes = seasonalItems
      .filter(
        (item) =>
          item.seasonStart &&
          item.seasonEnd &&
          item.seasonStart <= dayEnd &&
          item.seasonEnd >= dayStart
      )
      .map((item) => ({
        menuItemId: item._id,
        name: item.name,
        category: item.category,
        basePrice: item.basePrice,
        seasonalPrice: item.seasonalPrice,
      }));

    daysOutput.push({
      date: targetDateStr,
      weekday: pred.weekday,
      weekdayName: pred.weekdayName,
      samples: pred.samples,
      confidence,
      totalExpectedOrders: pred.totalExpectedOrders,
      totalExpectedGuests: pred.totalExpectedGuests,
      staffingAlerts,
      seasonalDishes,
      hourly,
    });
  }

  return res.status(200).json({
    weeksSampled: weeks,
    avgDwellMins,
    tablesPerWaiter: FORECAST_CONFIG.TABLES_PER_WAITER,
    days: daysOutput,
  });
}

export async function forecastAccuracy(req, res) {
  const tz = getTz();
  const days = Math.min(30, Math.max(1, Number.parseInt(req.query.days, 10) || 14));
  const weeks = Math.min(
    26,
    Math.max(1, Number.parseInt(req.query.weeks, 10) || FORECAST_CONFIG.WEEKS_DEFAULT)
  );

  const todayStr = formatLocalDate(new Date(), tz);
  const endBacktestStr = addDaysStr(todayStr, -1);
  const startBacktestStr = addDaysStr(endBacktestStr, -(days - 1));
  const historyStartStr = addDaysStr(startBacktestStr, -(weeks * 7));

  const { cells, openDates } = await loadHistory({
    startDate: makeDayStart(historyStartStr),
    endDate: makeDayEnd(endBacktestStr),
    timeZone: tz,
  });

  let modelAbsErrSum = 0;
  let baselineAbsErrSum = 0;
  let evaluatedDays = 0;
  let hourlyAbsErrSum = 0;
  let hourlyEvaluatedCount = 0;

  const dailyResults = [];

  for (let i = 0; i < days; i += 1) {
    const targetDateStr = addDaysStr(startBacktestStr, i);
    if (!openDates.has(targetDateStr)) continue;

    const pred = predictDay({
      targetDateStr,
      cells,
      openDates,
      weeks,
      decay: FORECAST_CONFIG.DECAY,
    });
    if (pred.samples === 0) continue;

    const lastWeekDateStr = addDaysStr(targetDateStr, -7);
    let actualTotal = 0;
    let lastWeekTotal = 0;

    for (let h = 0; h < 24; h += 1) {
      const actualCell = cells.get(getCellKey(targetDateStr, h));
      const actualOrders = actualCell ? actualCell.orders : 0;
      actualTotal += actualOrders;

      const lwCell = cells.get(getCellKey(lastWeekDateStr, h));
      lastWeekTotal += lwCell ? lwCell.orders : 0;

      if (
        h >= FORECAST_CONFIG.OPERATING_START_HOUR &&
        h <= FORECAST_CONFIG.OPERATING_END_HOUR
      ) {
        hourlyAbsErrSum += Math.abs(pred.hourly[h].expectedOrders - actualOrders);
        hourlyEvaluatedCount += 1;
      }
    }

    const modelErr = round2(Math.abs(pred.totalExpectedOrders - actualTotal));
    const baselineErr = round2(Math.abs(lastWeekTotal - actualTotal));

    modelAbsErrSum += modelErr;
    baselineAbsErrSum += baselineErr;
    evaluatedDays += 1;

    dailyResults.push({
      date: targetDateStr,
      actualOrders: actualTotal,
      predictedOrders: pred.totalExpectedOrders,
      lastWeekOrders: lastWeekTotal,
      modelAbsError: modelErr,
      baselineAbsError: baselineErr,
    });
  }

  return res.status(200).json({
    evaluatedDays,
    weeks,
    modelDailyMAE: evaluatedDays > 0 ? round2(modelAbsErrSum / evaluatedDays) : 0,
    baselineDailyMAE: evaluatedDays > 0 ? round2(baselineAbsErrSum / evaluatedDays) : 0,
    hourlyMeanError:
      hourlyEvaluatedCount > 0 ? round2(hourlyAbsErrSum / hourlyEvaluatedCount) : 0,
    dailyResults,
  });
}
