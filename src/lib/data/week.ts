/**
 * Mon–Sun week arithmetic for the Weekly Performance tab.
 *
 * Pure calendar math on UTC date-parts — the ad platforms bucket by their own local day, and
 * our warehouse stores those local `YYYY-MM-DD` strings, so we compare date strings directly
 * rather than wall-clock instants. "Last complete week" is the most recent Monday→Sunday that
 * has fully elapsed.
 */

export interface WeekRange {
  /** Inclusive Monday, YYYY-MM-DD. */
  start: string;
  /** Inclusive Sunday, YYYY-MM-DD. */
  end: string;
}

const iso = (d: Date): string => d.toISOString().slice(0, 10);

/** The most recent fully-elapsed Monday→Sunday week, relative to `now`. */
export function lastCompleteWeek(now: Date = new Date()): WeekRange {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dow = d.getUTCDay(); // 0 Sun .. 6 Sat
  const sinceMonday = (dow + 6) % 7; // days from this week's Monday
  const thisMonday = new Date(d);
  thisMonday.setUTCDate(d.getUTCDate() - sinceMonday);
  const lastMonday = new Date(thisMonday);
  lastMonday.setUTCDate(thisMonday.getUTCDate() - 7);
  const lastSunday = new Date(lastMonday);
  lastSunday.setUTCDate(lastMonday.getUTCDate() + 6);
  return { start: iso(lastMonday), end: iso(lastSunday) };
}

/** The Mon→Sun week immediately before `range` (for week-over-week comparison). */
export function previousWeek(range: WeekRange): WeekRange {
  const shift = (d: string, n: number): string => {
    const x = new Date(`${d}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() + n);
    return iso(x);
  };
  return { start: shift(range.start, -7), end: shift(range.end, -7) };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "23–29 Nov 2026" or "28 Nov – 4 Dec 2026" (crosses a month boundary). */
export function formatWeekLabel(range: WeekRange): string {
  const s = new Date(`${range.start}T00:00:00Z`);
  const e = new Date(`${range.end}T00:00:00Z`);
  const sd = s.getUTCDate(), ed = e.getUTCDate();
  const sm = MONTHS[s.getUTCMonth()], em = MONTHS[e.getUTCMonth()];
  const ey = e.getUTCFullYear();
  if (sm === em) return `${sd}–${ed} ${em} ${ey}`;
  return `${sd} ${sm} – ${ed} ${em} ${ey}`;
}
