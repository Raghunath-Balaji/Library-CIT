// Port of backend/app/ops/stats.py compute_stats (XP, level, weekly streak, badges, last-week recap). Parity fixtures:
// seed/fixtures/parity/stats.json (made by the Python code). Free edition: computed on the device from the student's loans.
import { dayString } from './renewal';

export const WEEKLY_XP_CAP = 300;
export const RETURN_XP = 20;
export const MIN_HOLD_DAYS = 2;

export interface StatsLoan {
  loanId?: string;
  status?: string;
  issueDate?: unknown;
  returnedDate?: unknown;
  category?: unknown;
}

export interface ComputedStats {
  xp: number;
  level: number;
  weekStreak: number;
  badges: { id: string; name: string }[];
  totalReturned: number;
  monthReturned: number;
  topCategories: string[];
  recap: { week: string; books: number; xp: number };
}

const DAY = 86_400_000;

/** Day number (ms at 00:00 UTC) of the first 10 characters when a valid ISO date; null otherwise (Python `_d`). */
function parseDay(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const s = String(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const ms = Date.parse(`${s}T00:00:00Z`);
  if (Number.isNaN(ms) || dayString(ms) !== s) return null;
  return ms;
}

/** ISO 8601 week key like '2026-W53'. */
export function weekKey(ms: number): string {
  const d = new Date(ms);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const thursday = ms + (3 - dow) * DAY;
  const year = new Date(thursday).getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  const week = Math.floor((thursday - jan1) / DAY / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

const weekStart = (ms: number) => ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY;

/** Level n starts at 100 * (n-1)^1.5 XP (level 1 at 0). */
export function levelFor(xp: number): number {
  let n = 1;
  while (xp >= 100 * n ** 1.5) n += 1;
  return n;
}

/** XP needed to reach the next level (level n+1 starts at 100 * n^1.5). */
export const xpForNextLevel = (level: number) => Math.ceil(100 * Math.pow(level, 1.5));

export function computeStats(loans: StatsLoan[], todayDay: string): ComputedStats {
  const today = parseDay(todayDay);
  if (today === null) throw new Error(`bad day: ${todayDay}`);
  const returned = loans.filter((l) => l.status === 'returned');
  const xpByWeek = new Map<string, number>();
  const cats = new Map<string, number>(); // insertion order = first seen, like Counter.most_common ties
  let kept = 0;
  for (const l of returned) {
    const out = parseDay(l.issueDate);
    const back = parseDay(l.returnedDate);
    if (out === null || back === null || Math.trunc((back - out) / DAY) < MIN_HOLD_DAYS) continue;
    kept += 1;
    const wk = weekKey(back);
    xpByWeek.set(wk, (xpByWeek.get(wk) ?? 0) + RETURN_XP);
    if (l.category) cats.set(String(l.category), (cats.get(String(l.category)) ?? 0) + 1);
  }
  let xp = 0;
  xpByWeek.forEach((v) => (xp += Math.min(v, WEEKLY_XP_CAP)));

  const activeWeeks = new Set<string>();
  for (const l of loans) {
    for (const f of [l.issueDate, l.returnedDate]) {
      const d = parseDay(f);
      if (d !== null) activeWeeks.add(weekKey(d));
    }
  }
  let streak = 0;
  let cur = weekStart(today);
  if (!activeWeeks.has(weekKey(cur))) cur -= 7 * DAY;
  while (activeWeeks.has(weekKey(cur))) {
    streak += 1;
    cur -= 7 * DAY;
  }

  const borrowed = new Set(loans.filter((l) => l.loanId).map((l) => l.loanId)).size;
  const badges = (
    [
      [borrowed >= 1, 'first-borrow', 'First Borrow'],
      [kept >= 5, 'five-books', 'Five Books'],
      [kept >= 10, 'ten-books', 'Ten Books'],
      [cats.size >= 3, 'explorer', 'Explorer (3 subjects)'],
      [cats.size >= 5, 'polyglot', 'Polyglot (5 subjects)'],
      [streak >= 4, 'month-streak', '4-week streak']
    ] as [boolean, string, string][]
  )
    .filter(([ok]) => ok)
    .map(([, id, name]) => ({ id, name }));

  const last = weekKey(weekStart(today) - 7 * DAY);
  let lastBooks = 0;
  let monthReturned = 0;
  const month = dayString(today).slice(0, 7);
  for (const l of returned) {
    const b = parseDay(l.returnedDate);
    if (b === null) continue;
    if (weekKey(b) === last) lastBooks += 1;
    if (dayString(b).slice(0, 7) === month) monthReturned += 1;
  }
  const topCategories = Array.from(cats.entries())
    .map(([c, n], i) => ({ c, n, i }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, 3)
    .map((x) => x.c);
  return {
    xp,
    level: levelFor(xp),
    weekStreak: streak,
    badges,
    totalReturned: returned.length,
    monthReturned,
    topCategories,
    recap: { week: last, books: lastBooks, xp: Math.min(xpByWeek.get(last) ?? 0, WEEKLY_XP_CAP) }
  };
}
