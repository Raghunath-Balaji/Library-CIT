import fixture from '../../../../seed/fixtures/parity/renewal.json';
import { RenewError, addDays, formatDue, istToday, loanDue, planRenewal, rulesFromDoc } from '../renewal';

describe('planRenewal parity with backend ops.core.plan_renewal', () => {
  it('has a meaningful fixture', () => {
    expect(fixture.cases.length).toBeGreaterThan(100);
    const codes = new Set(fixture.cases.map((c: any) => c.expect.error ?? 'ok'));
    expect(codes).toEqual(new Set(['ok', 'already_renewed', 'requested_by_other', 'not_active', 'not_your_loan', 'overdue', 'no_due_date']));
  });

  it.each(fixture.cases.map((c: any) => [c.name, c]))('%s', (_n, c: any) => {
    const rules = rulesFromDoc(c.rules);
    if (c.expect.error) {
      let err: unknown;
      try {
        planRenewal(c.loan, c.uid, c.today, rules, c.pending);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(RenewError);
      expect((err as RenewError).code).toBe(c.expect.error);
    } else {
      expect(planRenewal(c.loan, c.uid, c.today, rules, c.pending)).toEqual(c.expect);
    }
  });
});

describe('date helpers', () => {
  it('formats like Python and adds days across month, year and leap boundaries', () => {
    expect(formatDue('2026-12-04')).toBe('Dec 04, 2026');
    expect(addDays('2026-12-31', 14)).toBe('2027-01-14');
    expect(addDays('2028-02-20', 14)).toBe('2028-03-05');
  });
  it('reads older display-string due dates and rejects bad ones', () => {
    expect(loanDue({ dueDate: 'Dec 14, 2026' })).toBe('2026-12-14');
    expect(loanDue({ dueDate: 'Feb 30, 2026' })).toBeNull();
    expect(loanDue({ dueAt: 'garbage', dueDate: 'nope' })).toBeNull();
    expect(loanDue({})).toBeNull();
  });
  it('library day is India time', () => {
    expect(istToday(Date.parse('2026-12-12T20:00:00Z'))).toBe('2026-12-13');
    expect(istToday(Date.parse('2026-12-12T10:00:00Z'))).toBe('2026-12-12');
  });
  it('ignores rule values outside their bounds', () => {
    expect(rulesFromDoc({ renewalDays: 999, maxRenewals: 2 }).renewalDays).toBe(14);
    expect(rulesFromDoc({ renewalDays: 7, maxRenewals: 2 })).toMatchObject({ renewalDays: 7, maxRenewals: 2 });
    expect(rulesFromDoc({ maxRenewals: true as any }).maxRenewals).toBe(1);
  });
});
