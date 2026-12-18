/**
 * Parses YYYY-MM-DD (or a Date) into a local midnight Date.
 */
export function parseDay(input) {
  if (!input) return null;

  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    return new Date(input.getFullYear(), input.getMonth(), input.getDate(), 0, 0, 0, 0);
  }

  const str = String(input).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const date = new Date(year, month, day, 0, 0, 0, 0);
    if (
      date.getFullYear() === year &&
      date.getMonth() === month &&
      date.getDate() === day
    ) {
      return date;
    }
    return null;
  }

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 0, 0, 0, 0);
}

/**
 * Returns local end-of-day (23:59:59.999) for a day input.
 */
export function endOfDay(input) {
  const day = parseDay(input);
  if (!day) return null;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999);
}

function parseHHMM(timeStr) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || '').trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes };
}

/**
 * Builds { date, startAt, endAt } for a shift.
 * If endTime is not after startTime, endAt is treated as the next day.
 */
export function buildTimes(dateInput, startTime, endTime) {
  const day = parseDay(dateInput);
  if (!day) {
    throw new Error(`Invalid shift date: ${dateInput}`);
  }

  const startParts = parseHHMM(startTime);
  const endParts = parseHHMM(endTime);
  if (!startParts || !endParts) {
    throw new Error('startTime and endTime must be in HH:MM format');
  }

  const startAt = new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    startParts.hours,
    startParts.minutes,
    0,
    0
  );

  const endAt = new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    endParts.hours,
    endParts.minutes,
    0,
    0
  );

  if (endAt <= startAt) {
    endAt.setDate(endAt.getDate() + 1);
  }

  return {
    date: day,
    startAt,
    endAt,
  };
}
