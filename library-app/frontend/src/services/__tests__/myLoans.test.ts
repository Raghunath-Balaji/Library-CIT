jest.mock('../../config/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ collection: jest.fn(), getDocs: jest.fn(), query: jest.fn(), where: jest.fn(), Timestamp: class {} }));

import { KV, syncMyLoans } from '../myLoans';

const memKV = (): KV & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, get: async (k) => data.get(k) ?? null, set: async (k, v) => void data.set(k, v) };
};
const loan = (id: string, over: Record<string, unknown> = {}) => ({
  loanId: id, status: 'active', issueDate: '2026-12-01', dueAt: '2026-12-15', updatedAt: { seconds: 1000, nanoseconds: 5 }, dueAtTs: { seconds: 2000, nanoseconds: 0 }, ...over
});

describe('syncMyLoans', () => {
  it('first sync reads everything, later syncs ask only for newer loans and merge them', async () => {
    const kv = memKV();
    const calls: Array<unknown> = [];
    const fetch = jest.fn(async (_uid: string, since: unknown) => {
      calls.push(since);
      if (!since) return [loan('A'), loan('B', { updatedAt: { seconds: 1500, nanoseconds: 9 } })];
      return [loan('A', { status: 'return_pending', updatedAt: { seconds: 1600, nanoseconds: 1 } })];
    });
    const first = await syncMyLoans('u1', { kv, fetch });
    expect(first.full).toBe(true);
    expect(first.loans.map((l) => l.loanId).sort()).toEqual(['A', 'B']);
    const second = await syncMyLoans('u1', { kv, fetch });
    expect(calls[1]).toEqual({ seconds: 1500, nanoseconds: 9 }); // newest updatedAt of the first sync, nanoseconds kept
    expect(second.full).toBe(false);
    expect(second.fetched).toBe(1);
    expect(second.loans.find((l) => l.loanId === 'A')!.status).toBe('return_pending');
    expect(second.loans.length).toBe(2);
    fetch.mockResolvedValue([]);
    const third = await syncMyLoans('u1', { kv, fetch });
    expect(fetch.mock.calls[2][1]).toEqual({ seconds: 1600, nanoseconds: 1 });
    expect(third.fetched).toBe(0);
    expect(third.loans.length).toBe(2);
  });

  it('caches per user and survives a corrupt cache', async () => {
    const kv = memKV();
    const fetch = jest.fn(async () => [loan('A')]);
    await syncMyLoans('u1', { kv, fetch });
    await syncMyLoans('u2', { kv, fetch });
    expect(fetch).toHaveBeenLastCalledWith('u2', null);
    kv.data.set('myLoans:v1:u1', '{not json');
    const r = await syncMyLoans('u1', { kv, fetch });
    expect(r.full).toBe(true);
  });

  it('older loans without updatedAt: sync from the epoch afterwards, so later writes are still found', async () => {
    const kv = memKV();
    const fetch = jest.fn(async (_u: string, since: unknown) => (since ? [] : [{ loanId: 'OLD', status: 'active', issueDate: '2026-01-01' }]));
    await syncMyLoans('u1', { kv, fetch });
    await syncMyLoans('u1', { kv, fetch });
    expect(fetch).toHaveBeenLastCalledWith('u1', { seconds: 1, nanoseconds: 0 });
  });

  it('sorts newest issue date first and skips docs without a loanId', async () => {
    const kv = memKV();
    const fetch = jest.fn(async () => [loan('A', { issueDate: '2026-11-01' }), loan('B', { issueDate: '2026-12-01' }), { status: 'x' }]);
    const r = await syncMyLoans('u1', { kv, fetch });
    expect(r.loans.map((l) => l.loanId)).toEqual(['B', 'A']);
  });
});
