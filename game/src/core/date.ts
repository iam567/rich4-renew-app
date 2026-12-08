/**
 * Game dates, packed like the original: year << 16 | month << 8 | day (docs/rules/01 §4.1).
 * Per the bug decisions (docs/rules/README #10-#12) the remake uses the real Gregorian calendar,
 * a selectable start date, and month arithmetic that clamps to the end of the month.
 */
export type PackedDate = number;

export const pack = (year: number, month: number, day: number): PackedDate => (year << 16) | (month << 8) | day;
export const year = (d: PackedDate) => d >>> 16;
export const month = (d: PackedDate) => (d >>> 8) & 0xff;
export const day = (d: PackedDate) => d & 0xff;

export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const daysInMonth = (y: number, m: number) => (m === 2 && isLeap(y) ? 29 : MONTH_DAYS[m - 1]);

/** Next day; also reports whether a new month began (the original runs month-start settlement then). */
export function nextDay(d: PackedDate): { date: PackedDate; newMonth: boolean } {
  let y = year(d), m = month(d), dd = day(d) + 1;
  if (dd <= daysInMonth(y, m)) return { date: pack(y, m, dd), newMonth: false };
  dd = 1;
  m += 1;
  if (m > 12) { m = 1; y += 1; }
  return { date: pack(y, m, dd), newMonth: true };
}

/** Days since 1970-01-01 (UTC), for differences and weekdays. */
export function serial(d: PackedDate): number {
  return Math.round(Date.UTC(year(d), month(d) - 1, day(d)) / 86400000);
}

export function addDays(d: PackedDate, n: number): PackedDate {
  const t = new Date((serial(d) + n) * 86400000);
  return pack(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** d + months, clamped to the last day of the target month (fixes the original's 8/31 + 1 month = 9/31). */
export function addMonths(d: PackedDate, n: number): PackedDate {
  let y = year(d), m = month(d) + n;
  y += Math.floor((m - 1) / 12);
  m = ((m - 1) % 12 + 12) % 12 + 1;
  return pack(y, m, Math.min(day(d), daysInMonth(y, m)));
}

export const daysBetween = (from: PackedDate, to: PackedDate) => serial(to) - serial(from);

/** 0 = Sunday, like the original's weekday. */
export const weekday = (d: PackedDate) => ((serial(d) % 7) + 7 + 4) % 7;

export function today(): PackedDate {
  const t = new Date();
  return pack(t.getFullYear(), t.getMonth() + 1, t.getDate());
}

export const format = (d: PackedDate) => `${year(d)}/${month(d)}/${day(d)}`;

/**
 * 除夕: the day before the lunar new year (the holiday table's lunar 12/31 — the last day of the lunar year, 29 or 30),
 * through Intl's Chinese calendar.
 */
export function lunarNewYearEve(d: PackedDate): boolean {
  // (up to 1.3.x only — see lunarEve: the devices' calendars do not agree, some have none)
  try {
    const f = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
    const t = addDays(d, 1), parts = f.formatToParts(new Date(Date.UTC(year(t), month(t) - 1, day(t))));
    return parts.find(p => p.type === 'month')?.value === '1' && parts.find(p => p.type === 'day')?.value === '1';
  } catch { return false; }
}

/**
 * The lunar new year's day of 1901–2100, one letter a year: days after January 20 in base 36 (from ICU's Chinese
 * calendar; 2027 put right by hand — February 6 as the almanac has it, where ICU says the 7th).
 */
const LUNAR_NEW_YEAR = 'uj9rf5od2lath6pe3mcvj8rg4od3lash6pf4mbuj7qg5od2l9sh7pf4nbtj8qg5od1kash7qe3mbti8rg5odvk9sh7qf3lbui8rg4nc2k9ti6pe3lbuj8rg5nc2l9sh6od3mbuj8qf4nc2lash6pd3mcuj8qf4nd1k9sg6pe3mbui7qg4nd2k9sh6pe4lati7qg5nc1k';

/**
 * 除夕 by the table (from 1.4.0, compat 'lunar-table'): the same on every device. lunarNewYearEve asks the device's own
 * calendar, and the devices do not agree — some have no Chinese calendar (never a 除夕), some put 2027's a day
 * earlier — so 武俠's gift fell on different days, 派對's phones parted there and 排行榜's replay did not follow
 * (2026-12-06: 20 honest records of that map).
 */
export function lunarEve(d: PackedDate): boolean {
  const t = addDays(d, 1), c = LUNAR_NEW_YEAR[year(t) - 1901];
  if (!c) return false;
  const n = new Date(Date.UTC(year(t), 0, 20 + parseInt(c, 36)));
  return month(t) === n.getUTCMonth() + 1 && day(t) === n.getUTCDate();
}
