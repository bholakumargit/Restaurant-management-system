import Counter from '../models/Counter.js';

/**
 * Formats a Date into YYYYMMDD using the configured timezone (default Asia/Kolkata).
 */
export function getLocalDateStamp(date = new Date(), timeZone = process.env.TZ || 'Asia/Kolkata') {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date).replace(/-/g, '');
}

/**
 * Atomically generates a sequential bill number in the format BILL-YYYYMMDD-0001.
 */
export async function generateBillNumber(date = new Date()) {
  const dateStamp = getLocalDateStamp(date);
  const counterKey = `BILL-${dateStamp}`;

  const counter = await Counter.findOneAndUpdate(
    { _id: counterKey },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const paddedSeq = String(counter.seq).padStart(4, '0');
  return `${counterKey}-${paddedSeq}`;
}
