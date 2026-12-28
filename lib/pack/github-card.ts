import type { ContributionData } from "../github";

/** Public, serialisable GitHub snapshot for the On GitHub card. */
export interface GithubSnapshot {
  /** Total contributions in the last year, formatted ("783"). */
  total: string;
  /** Last 52 full weeks × 7 days, level 0..4, oldest week first. */
  weeks: number[][];
  /**
   * Exact contributions per day in the same layout; null where the source
   * gave only a level (the public calendar without a token and without a
   * readable tooltip). Never invented.
   */
  counts: (number | null)[][];
  /** Calendar date (YYYY-MM-DD, as GitHub states it) of the first day. */
  start: string;
}

/** "3 contributions on July 14th." → 3; "No contributions on …" → 0; anything else → null. */
export function countFromLabel(label: string | undefined): number | null {
  if (!label) return null;
  const m = /^(\d[\d,]*|No)\s+contributions?/i.exec(label.trim());
  if (!m) return null;
  return m[1].toLowerCase() === "no" ? 0 : Number(m[1].replace(/,/g, ""));
}

/** Fold the day list into 52 columns of 7, aligned so the last column ends on the last day. */
export function toSnapshot(data: ContributionData | null): GithubSnapshot | null {
  if (!data || !data.days.length) return null;
  const days = data.days.slice(-52 * 7);
  const weeks: number[][] = [];
  const counts: (number | null)[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    const week = days.slice(i, i + 7);
    weeks.push(week.map((d) => d.level));
    counts.push(week.map((d) => (typeof d.count === "number" ? d.count : countFromLabel(d.label))));
  }
  return { total: data.total, weeks, counts, start: days[0].date };
}

/** The calendar date of a cell, from the snapshot's own start date: no timezone arithmetic. */
export function dayOf(snapshot: GithubSnapshot, week: number, day: number): string {
  const [y, m, d] = snapshot.start.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d + week * 7 + day);
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * One formatter for every long date: toLocaleDateString with options builds a
 * new one per call, and the calendar grid labels 182 days at once.
 */
const LONG_DATE = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** "Tuesday, 3 March 2026" for a YYYY-MM-DD date, read as a calendar date. */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return LONG_DATE.format(Date.UTC(y, m - 1, d));
}

/** "4 contributions", "1 contribution", "No contributions", or "Activity level 2 of 4" without a count. */
export function countLabel(count: number | null, level: number): string {
  if (count === null) return `Activity level ${Math.max(0, Math.min(4, level))} of 4`;
  if (count === 0) return "No contributions";
  return `${count} contribution${count === 1 ? "" : "s"}`;
}

/** Weeks shown at once: half a year reads at a comfortable cell size on a card. */
export const RANGE_WEEKS = 26;

/** Which weeks a range covers: 0 = the latest weeks, 1 = the half year before them. */
export function rangeWeeks(
  snapshot: GithubSnapshot,
  range: 0 | 1,
): { offset: number; count: number } {
  const total = snapshot.weeks.length;
  const count = Math.min(RANGE_WEEKS, total);
  const offset = range === 0 ? total - count : Math.max(0, total - 2 * count);
  return { offset, count };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "9 Mar" for a YYYY-MM-DD date (with the year when asked). */
export function shortDate(iso: string, withYear = false): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}

/** "9 Mar to 6 Sep 2026", or "11 Sep 2025 to 11 Mar 2026" across a year end. */
export function rangeLabel(snapshot: GithubSnapshot, range: 0 | 1): string {
  const { offset, count } = rangeWeeks(snapshot, range);
  const first = dayOf(snapshot, offset, 0);
  const last = dayOf(snapshot, offset + count - 1, 6);
  const spansYears = first.slice(0, 4) !== last.slice(0, 4);
  return `${shortDate(first, spansYears)} to ${shortDate(last, true)}`;
}

/** Month names at the first column of each month in a range, as range-relative weeks. */
export function monthLabels(
  snapshot: GithubSnapshot,
  range: 0 | 1,
): { week: number; label: string }[] {
  const { offset, count } = rangeWeeks(snapshot, range);
  const out: { week: number; label: string }[] = [];
  let prev = "";
  for (let w = 0; w < count; w++) {
    const iso = dayOf(snapshot, offset + w, 0);
    const month = iso.slice(0, 7);
    if (month !== prev) {
      out.push({ week: w, label: MONTHS[Number(iso.slice(5, 7)) - 1] });
      prev = month;
    }
  }
  return out;
}

/** Monochrome levels, paper to ink, in equal steps of lightness: one contribution is never taken for none. */
export const CALENDAR_INK = ["#c0c7bb", "#a5b09f", "#83917d", "#5e6c57", "#3a443a"];
