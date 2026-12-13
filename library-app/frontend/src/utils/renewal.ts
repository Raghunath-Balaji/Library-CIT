// Port of backend/app/ops/core.py (OpsRules, plan_renewal). Parity fixtures: seed/fixtures/parity/renewal.json, produced by the
// Python code, so the two stay identical. Dates are YYYY-MM-DD strings in UTC arithmetic (no local time zone involved).

export interface OpsRules {
  loanDays: number;
  renewalDays: number;
  maxRenewals: number;
  reminderLeadDays: number;
  overdueRepeatDays: number;
  overdueMaxNotices: number;
}

export const DEFAULT_RULES: OpsRules = { loanDays: 14, renewalDays: 14, maxRenewals: 1, reminderLeadDays: 1, overdueRepeatDays: 3, overdueMaxNotices: 5 };

// (min, max) per rule; a stored value outside its bounds is ignored so one bad write cannot stop renewals or reminders.
const RULE_BOUNDS: Record<keyof OpsRules, [number, number]> = {
  loanDays: [1, 60],
  renewalDays: [1, 30],
  maxRenewals: [0, 3],
  reminderLeadDays: [0, 7],
  overdueRepeatDays: [1, 30],
  overdueMaxNotices: [0, 10]
};

export function rulesFromDoc(doc: Record<string, unknown> | null | undefined): OpsRules {
  const out: OpsRules = { ...DEFAULT_RULES };
  for (const k of Object.keys(RULE_BOUNDS) as (keyof OpsRules)[]) {
    const v = doc?.[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= RULE_BOUNDS[k][0] && v <= RULE_BOUNDS[k][1]) out[k] = Math.trunc(v);
  }
  return out;
}

export class RenewError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'RenewError';
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;

const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s);
const parseDay = (s: string): number => {
  const ms = Date.parse(`${s.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(ms)) throw new Error('bad day');
  return ms;
};
export const dayString = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export function addDays(day: string, n: number): string {
  return dayString(parseDay(day) + n * DAY_MS);
}

/** 'Dec 04, 2026', the app's stored display string (Python `%b %d, %Y`). */
export function formatDue(day: string): string {
  const d = new Date(parseDay(day));
  return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, '0')}, ${d.getUTCFullYear()}`;
}

/** Due day from `dueAt` (YYYY-MM-DD) or, for older loans, the display string in `dueDate` ('Dec 14, 2026'). */
export function loanDue(loan: { dueAt?: unknown; dueDate?: unknown }): string | null {
  if (isDay(loan.dueAt)) {
    try {
      parseDay(loan.dueAt);
      return loan.dueAt.slice(0, 10);
    } catch {
      // fall through to the display string
    }
  }
  if (typeof loan.dueDate === 'string') {
    const m = /^([A-Za-z]{3}) (\d{1,2}), (\d{4})$/.exec(loan.dueDate.trim());
    const mi = m ? MONTHS.indexOf(m[1]) : -1;
    if (m && mi >= 0) {
      const d = new Date(Date.UTC(Number(m[3]), mi, Number(m[2])));
      if (d.getUTCMonth() === mi && d.getUTCDate() === Number(m[2])) return dayString(d.getTime());
    }
  }
  return null;
}

const IST_MS = 5.5 * 3_600_000;
/** Today in India Standard Time (the library's day), as YYYY-MM-DD. */
export const istToday = (nowMs: number): string => dayString(nowMs + IST_MS);

export interface RenewPatch {
  dueAt: string;
  dueDate: string;
  renewals: number;
}

export interface RenewableLoan {
  studentUid?: string;
  status?: string;
  renewals?: number;
  dueAt?: unknown;
  dueDate?: unknown;
}

/** Fields to write for a self-service renewal, or throws RenewError. One renewal by default, never once overdue. */
export function planRenewal(loan: RenewableLoan, uid: string, today: string, rules: OpsRules, otherPendingBorrow: boolean): RenewPatch {
  if (loan.studentUid !== uid) throw new RenewError('not_your_loan');
  if (loan.status !== 'active') throw new RenewError('not_active');
  const used = Math.trunc(Number(loan.renewals ?? 0)) || 0;
  if (used >= rules.maxRenewals) throw new RenewError('already_renewed');
  const due = loanDue(loan);
  if (due === null) throw new RenewError('no_due_date');
  if (due < today) throw new RenewError('overdue');
  if (otherPendingBorrow) throw new RenewError('requested_by_other');
  const newDue = addDays(due, rules.renewalDays);
  return { dueAt: newDue, dueDate: formatDue(newDue), renewals: used + 1 };
}
