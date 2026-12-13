// Port of backend/app/ops/core.py due_reminders / overdue_alerts and the texts run_morning sends. Parity fixtures:
// seed/fixtures/parity/notices.json (made by the Python code). Free edition: notices are computed on the device from the
// student's loans, so there is no server job, no per-loan "already sent" flag and no email; every call is a pure function.
import { OpsRules, addDays, formatDue, loanDue } from './renewal';

export interface NoticeLoan {
  loanId?: string;
  status?: string;
  bookTitle?: string;
  dueAt?: unknown;
  dueDate?: unknown;
  reminderSentAt?: unknown;
  overdueNotifiedAt?: unknown;
  overdueNotifyCount?: unknown;
}

export interface Notice {
  id: string;
  type: 'due_soon' | 'overdue';
  title: string;
  body: string;
  loanId: string;
}

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const titleOf = (l: NoticeLoan) => (l.bookTitle ? l.bookTitle : 'Your book');

/** Active loans due within the lead window (including a missed earlier day) not yet reminded. */
export function dueReminders<T extends NoticeLoan>(loans: T[], today: string, rules: OpsRules): T[] {
  const last = addDays(today, rules.reminderLeadDays);
  return loans.filter((l) => {
    const due = loanDue(l);
    if (l.status !== 'active' || due === null || l.reminderSentAt) return false;
    return today <= due && due <= last;
  });
}

/** [loan, sendEmail] for active overdue loans: first notice at once, then every N days, capped. */
export function overdueAlerts<T extends NoticeLoan>(loans: T[], today: string, rules: OpsRules): Array<[T, boolean]> {
  const out: Array<[T, boolean]> = [];
  for (const l of loans) {
    const due = loanDue(l);
    if (l.status !== 'active' || due === null || due >= today) continue;
    const count = Math.trunc(Number(l.overdueNotifyCount ?? 0)) || 0;
    if (count >= rules.overdueMaxNotices) continue;
    if (l.overdueNotifiedAt) {
      const lastDay = String(l.overdueNotifiedAt).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(lastDay) && !Number.isNaN(dayMs(lastDay))) {
        if ((dayMs(today) - dayMs(lastDay)) / 86_400_000 < rules.overdueRepeatDays) continue;
      }
    }
    out.push([l, count === 0]);
  }
  return out;
}

export function dueSoonText(l: NoticeLoan): { title: string; body: string } {
  return { title: 'Book due soon', body: `"${titleOf(l)}" is due ${formatDue(loanDue(l) as string)}.` };
}

export function overdueText(l: NoticeLoan, today: string): { title: string; body: string } {
  const days = Math.round((dayMs(today) - dayMs(loanDue(l) as string)) / 86_400_000);
  return { title: 'Book overdue', body: `"${titleOf(l)}" is ${days} day(s) overdue. Please return it.` };
}

/**
 * The student's current notices, newest concern first (overdue before due soon). Server-side "already sent" flags and repeat
 * counters are ignored: on the device a notice stays while its condition holds, and read state is kept separately.
 * The id embeds the due day, so a renewed loan raises a fresh notice.
 */
export function computeNotices(loans: NoticeLoan[], today: string, rules: OpsRules): Notice[] {
  const clean = loans.map((l) => ({ ...l, reminderSentAt: undefined, overdueNotifiedAt: undefined, overdueNotifyCount: 0 }));
  const out: Notice[] = [];
  const late = overdueAlerts(clean, today, { ...rules, overdueMaxNotices: Number.MAX_SAFE_INTEGER });
  for (const [l] of late) {
    out.push({ id: `overdue:${l.loanId}:${loanDue(l)}`, type: 'overdue', loanId: String(l.loanId ?? ''), ...overdueText(l, today) });
  }
  for (const l of dueReminders(clean, today, rules)) {
    out.push({ id: `due_soon:${l.loanId}:${loanDue(l)}`, type: 'due_soon', loanId: String(l.loanId ?? ''), ...dueSoonText(l) });
  }
  return out;
}
