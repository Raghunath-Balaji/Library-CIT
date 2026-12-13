import { adminGet, adminSet, clearFirestore, createUser, signInAs } from '../../../tests/support/emulatorAuth';
import { renewLoan } from '../loanRenewal';
import { RenewError, addDays, istToday } from '../../utils/renewal';
import { dueAtTimestamp } from '../../utils/loanTime';

// Free-edition renewal is a client transaction + security rules; in the full edition the server renews.
(process.env.EXPO_PUBLIC_EDITION === 'full' ? describe.skip : describe)('client renewal (emulator)', () => {
  let aliceUid = '';
  const today = istToday(Date.now());
  const mkLoan = (id: string, over: Record<string, unknown> = {}) => {
    const dueAt = (over.dueAt as string) ?? addDays(today, 5);
    return adminSet('loans', id, {
      loanId: id, studentUid: aliceUid, status: 'active', bookId: `LIB1:${id}`, dueAt, dueAtTs: dueAtTimestamp(dueAt), renewals: 0, ...over
    });
  };
  beforeAll(async () => {
    aliceUid = (await createUser('alice@college.edu')).uid;
  });
  beforeEach(async () => {
    await clearFirestore();
    await signInAs('alice@college.edu');
  });

  it('renews once, extending dueAt by the rule days; a second renewal is refused', async () => {
    await mkLoan('R1');
    const r = await renewLoan('R1');
    expect(r.dueAt).toBe(addDays(addDays(today, 5), 14));
    expect(r.renewals).toBe(1);
    const stored = await adminGet('loans', 'R1');
    expect(stored.renewals).toBe(1);
    expect(stored.dueAt).toBe(r.dueAt);
    await expect(renewLoan('R1')).rejects.toMatchObject({ code: 'already_renewed' });
  });

  it('refuses overdue, locked, foreign and undated loans with the server codes', async () => {
    await mkLoan('OV', { dueAt: addDays(today, -2) });
    await expect(renewLoan('OV')).rejects.toMatchObject({ code: 'overdue' });
    await mkLoan('LK');
    await adminSet('borrowLocks', 'LIB1:LK', { studentUid: 'someone-else' });
    await expect(renewLoan('LK')).rejects.toMatchObject({ code: 'requested_by_other' });
    await mkLoan('FO', { studentUid: 'other' });
    await expect(renewLoan('FO')).rejects.toBeInstanceOf(Error);
    await adminSet('loans', 'OLD', { loanId: 'OLD', studentUid: aliceUid, status: 'active', bookId: 'LIB1:OLD', dueAt: addDays(today, 3), renewals: 0 });
    await expect(renewLoan('OLD')).rejects.toBeInstanceOf(RenewError);
    await expect(renewLoan('OLD')).rejects.toMatchObject({ code: 'ask_desk' });
  });

  it('honours config/rules (renewalDays 7, maxRenewals 2)', async () => {
    await adminSet('config', 'rules', { renewalDays: 7, maxRenewals: 2 });
    await mkLoan('R2');
    expect((await renewLoan('R2')).dueAt).toBe(addDays(addDays(today, 5), 7));
    expect((await renewLoan('R2')).renewals).toBe(2);
    await expect(renewLoan('R2')).rejects.toMatchObject({ code: 'already_renewed' });
  });

  it('two simultaneous renewals of one loan: exactly one wins (5 rounds)', async () => {
    for (let i = 0; i < 5; i++) {
      const id = `C${i}`;
      await mkLoan(id);
      const out = await Promise.allSettled([renewLoan(id), renewLoan(id)]);
      const ok = out.filter((o) => o.status === 'fulfilled');
      const bad = out.filter((o) => o.status === 'rejected') as PromiseRejectedResult[];
      expect(ok).toHaveLength(1);
      expect(bad).toHaveLength(1);
      expect(bad[0].reason.code).toBe('already_renewed');
      expect((await adminGet('loans', id)).renewals).toBe(1);
    }
  });
});
