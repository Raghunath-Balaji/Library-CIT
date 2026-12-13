import fx from '../../../../seed/fixtures/parity/notices.json';
import { computeNotices, dueReminders, dueSoonText, overdueAlerts, overdueText } from '../notices';
import { rulesFromDoc } from '../renewal';

describe('notices parity with ops/core.py', () => {
  const cases = fx.cases as any[];
  it('has the fixture cases', () => expect(cases.length).toBeGreaterThanOrEqual(20));
  it.each(cases.map((c, i) => [i, c.today, JSON.stringify(c.rules)]))('case %i (%s, rules %s)', (i) => {
    const c = cases[i as number];
    const rules = rulesFromDoc(c.rules);
    const due = dueReminders(fx.loans as any[], c.today, rules).map((l: any) => ({ loanId: l.loanId, ...dueSoonText(l) }));
    expect(due).toEqual(c.due.map((d: any) => ({ loanId: d.loanId, title: d.title, body: d.body })));
    const over = overdueAlerts(fx.loans as any[], c.today, rules).map(([l, email]: any) => ({ loanId: l.loanId, email, ...overdueText(l, c.today) }));
    expect(over).toEqual(c.overdue);
  });
});

describe('computeNotices', () => {
  const rules = rulesFromDoc(null);
  const loan = (over: object) => ({ loanId: 'L1', status: 'active', bookTitle: 'Dune', dueAt: '2026-12-13', ...over });
  it('lists overdue first, then due soon, ignoring server flags', () => {
    const n = computeNotices(
      [loan({ loanId: 'A', dueAt: '2026-12-13' }), loan({ loanId: 'B', dueAt: '2026-12-10', overdueNotifyCount: 9, overdueNotifiedAt: '2026-12-12' }), loan({ loanId: 'C', dueAt: '2026-12-30' })],
      '2026-12-12',
      rules
    );
    expect(n.map((x) => x.id)).toEqual(['overdue:B:2026-12-10', 'due_soon:A:2026-12-13']);
    expect(n[0].body).toBe('"Dune" is 2 day(s) overdue. Please return it.');
  });
  it('a renewed loan raises a new notice id and returned loans raise none', () => {
    expect(computeNotices([loan({ status: 'returned' })], '2026-12-12', rules)).toEqual([]);
    expect(computeNotices([loan({ dueAt: '2026-12-13' })], '2026-12-12', rules)[0].id).not.toBe(computeNotices([loan({ dueAt: '2026-12-27' })], '2026-12-26', rules)[0].id);
  });
});
