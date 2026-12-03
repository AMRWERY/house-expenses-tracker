/**
 * The budget month. It does not follow the calendar: month X runs from day 28 of the month before up to day 27 of X
 * (December = 28 November to 27 December). Expenses stay stored with their real calendar date; the month they belong to is
 * worked out here, in one place, so the app and the server always agree.
 * `m` is 0-based (like Date).
 */
export const PERIOD_START_DAY = 28;

/** The key of the "savings" category: money is put in it, never taken out. */
export const SAVINGS_KEY = "savings";

const pad = (n: number) => String(n).padStart(2, "0");

/** The budget month a calendar date belongs to: the 28th and later count towards the next month. */
export const periodOf = (y: number, m: number, day: number): { y: number; m: number } => {
  if (day < PERIOD_START_DAY) return { y, m };
  return m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 };
};

/** First and last day (YYYY-MM-DD, inclusive) of a budget month. */
export const periodBounds = (y: number, m: number) => {
  const prev = m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 };
  return {
    from: `${prev.y}-${pad(prev.m + 1)}-${pad(PERIOD_START_DAY)}`,
    to: `${y}-${pad(m + 1)}-${pad(PERIOD_START_DAY - 1)}`,
  };
};

/** Same as periodOf, for anything shaped like a record with y / m / day. */
export const periodOfRecord = (r: { y: number; m: number; day: number }) => periodOf(r.y, r.m, r.day);

/** "2026-11" style key, handy for maps. */
export const periodKey = (r: { y: number; m: number; day: number }) => {
  const p = periodOf(r.y, r.m, r.day);
  return `${p.y}-${p.m}`;
};
