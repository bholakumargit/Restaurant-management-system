import FORECAST_CONFIG from '../config/forecast.js';
import Order from '../models/Order.js';

export const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatLocalDate(
  date = new Date(),
  timeZone = process.env.TZ || 'Asia/Kolkata'
) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function addDaysStr(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getWeekdayFromStr(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getCellKey(dateStr, hour) {
  return `${dateStr}|${hour}`;
}

/**
 * Aggregates non-cancelled orders by local date and hour in TZ.
 * Returns { cells: Map<'YYYY-MM-DD|H', { orders, guests }>, openDates: Set<'YYYY-MM-DD'> }.
 */
export async function loadHistory({
  startDate,
  endDate,
  timeZone = process.env.TZ || 'Asia/Kolkata',
} = {}) {
  const match = { status: { $ne: 'cancelled' } };
  if (startDate || endDate) {
    match.seatedAt = {};
    if (startDate) match.seatedAt.$gte = startDate;
    if (endDate) match.seatedAt.$lte = endDate;
  }

  const rows = await Order.aggregate([
    { $match: match },
    {
      $project: {
        partySize: 1,
        dateStr: {
          $dateToString: {
            format: '%Y-%m-%d',
            date: '$seatedAt',
            timezone: timeZone,
          },
        },
        hour: {
          $toInt: {
            $dateToString: {
              format: '%H',
              date: '$seatedAt',
              timezone: timeZone,
            },
          },
        },
      },
    },
    {
      $group: {
        _id: { dateStr: '$dateStr', hour: '$hour' },
        orders: { $sum: 1 },
        guests: { $sum: '$partySize' },
      },
    },
  ]);

  const cells = new Map();
  const openDates = new Set();

  for (const row of rows) {
    const { dateStr, hour } = row._id;
    openDates.add(dateStr);
    cells.set(getCellKey(dateStr, hour), {
      orders: row.orders,
      guests: row.guests,
    });
  }

  return { cells, openDates };
}

/**
 * Builds weekday (0..6) x hour (0..23) averages, zero-filled over openDates.
 */
export function buildHeatmap(cells, openDates) {
  const weekdayCounts = Array(7).fill(0);
  const orderTotals = Array.from({ length: 7 }, () => Array(24).fill(0));
  const guestTotals = Array.from({ length: 7 }, () => Array(24).fill(0));

  for (const dateStr of openDates) {
    const wd = getWeekdayFromStr(dateStr);
    weekdayCounts[wd] += 1;
    for (let h = 0; h < 24; h += 1) {
      const cell = cells.get(getCellKey(dateStr, h));
      if (cell) {
        orderTotals[wd][h] += cell.orders;
        guestTotals[wd][h] += cell.guests;
      }
    }
  }

  let maxAvgOrders = 0;
  const grid = [];

  for (let wd = 0; wd < 7; wd += 1) {
    const denom = weekdayCounts[wd];
    const hours = [];
    for (let h = 0; h < 24; h += 1) {
      const avgOrders = denom > 0 ? round2(orderTotals[wd][h] / denom) : 0;
      const avgGuests = denom > 0 ? round2(guestTotals[wd][h] / denom) : 0;
      if (avgOrders > maxAvgOrders) {
        maxAvgOrders = avgOrders;
      }
      hours.push({ hour: h, avgOrders, avgGuests });
    }
    grid.push({
      weekday: wd,
      weekdayName: WEEKDAY_NAMES[wd],
      openDays: denom,
      hours,
    });
  }

  return {
    grid,
    weekdayCounts,
    maxAvgOrders,
  };
}

/**
 * Predicts hourly orders & guests for targetDateStr using weighted same-weekday history.
 * Weight = decay^(k-1) over the last `weeks` weeks, sampling only openDates.
 */
export function predictDay({
  targetDateStr,
  cells,
  openDates,
  weeks = FORECAST_CONFIG.WEEKS_DEFAULT,
  decay = FORECAST_CONFIG.DECAY,
}) {
  const sampledWeeks = [];

  for (let k = 1; k <= weeks; k += 1) {
    const sampleDateStr = addDaysStr(targetDateStr, -7 * k);
    if (openDates.has(sampleDateStr)) {
      sampledWeeks.push({
        k,
        dateStr: sampleDateStr,
        weight: Math.pow(decay, k - 1),
      });
    }
  }

  const totalWeight = sampledWeeks.reduce((sum, s) => sum + s.weight, 0);
  const hourly = [];
  let totalOrders = 0;
  let totalGuests = 0;

  for (let h = 0; h < 24; h += 1) {
    let expectedOrders = 0;
    let expectedGuests = 0;

    if (totalWeight > 0) {
      let weightedOrders = 0;
      let weightedGuests = 0;
      for (const s of sampledWeeks) {
        const cell = cells.get(getCellKey(s.dateStr, h));
        if (cell) {
          weightedOrders += s.weight * cell.orders;
          weightedGuests += s.weight * cell.guests;
        }
      }
      expectedOrders = round2(weightedOrders / totalWeight);
      expectedGuests = round2(weightedGuests / totalWeight);
    }

    totalOrders += expectedOrders;
    totalGuests += expectedGuests;
    hourly.push({
      hour: h,
      expectedOrders,
      expectedGuests,
    });
  }

  return {
    date: targetDateStr,
    weekday: getWeekdayFromStr(targetDateStr),
    weekdayName: WEEKDAY_NAMES[getWeekdayFromStr(targetDateStr)],
    samples: sampledWeeks.length,
    hourly,
    totalExpectedOrders: round2(totalOrders),
    totalExpectedGuests: round2(totalGuests),
  };
}

/**
 * Estimates tables in use per hour from expected arrivals and dwell time (looking back up to 3 hours).
 */
export function occupancy(hourlyPredictions, dwellMins = FORECAST_CONFIG.DEFAULT_DWELL_MINS) {
  const dwellHours = Math.max(0.25, dwellMins / 60);
  const arrivals = Array.isArray(hourlyPredictions)
    ? hourlyPredictions.map((entry) =>
        typeof entry === 'number' ? entry : Number(entry?.expectedOrders) || 0
      )
    : Array(24).fill(0);

  const tablesInUse = [];
  for (let h = 0; h < 24; h += 1) {
    let sum = 0;
    for (let offset = 0; offset <= 3; offset += 1) {
      const prevHour = h - offset;
      if (prevHour < 0) break;
      const weight = Math.max(0, Math.min(1, dwellHours - offset));
      sum += arrivals[prevHour] * weight;
    }
    tablesInUse.push(round2(sum));
  }

  return tablesInUse;
}
