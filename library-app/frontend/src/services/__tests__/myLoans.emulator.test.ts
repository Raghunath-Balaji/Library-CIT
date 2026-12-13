import { readStats, resetReads } from '../../../tests/support/readCounter';
import { adminSet, clearFirestore, createUser, signInAs } from '../../../tests/support/emulatorAuth';

jest.mock('firebase/firestore', () =>
  require('../../../tests/support/readCounter').wrapFirestore(jest.requireActual('firebase/firestore'))
);

import { FirestoreLendingRepository } from '../firestoreAdapter';
import { KV, syncMyLoans } from '../myLoans';
import { Book } from '../../types';

const repo = new FirestoreLendingRepository();
const kv = (): KV => {
  const m = new Map<string, string>();
  return { get: async (k) => m.get(k) ?? null, set: async (k, v) => void m.set(k, v) };
};
const book = { id: 'LIB1:CS01-1', title: 'T', author: 'A', category: 'Computer Science', shelfId: 'SH-CS-1', row: 1, status: 'on_shelf' } as unknown as Book;

// A Firestore query that returns nothing is billed as one read (the counter only counts returned documents).
const billed = (docs: number) => Math.max(1, docs);

// myLoans is a free-edition path: in the full edition the server writes notices and stats, and the borrower's return write stays status-only.
(process.env.EXPO_PUBLIC_EDITION === 'full' ? describe.skip : describe)('myLoans incremental sync (emulator)', () => {
  let aliceUid = '';
  beforeAll(async () => {
    await createUser('admin@college.edu', { role: 'admin' });
    aliceUid = (await createUser('alice@college.edu')).uid;
  });
  beforeEach(async () => {
    await clearFirestore();
    await adminSet('books', book.id, book as unknown as Record<string, unknown>);
  });

  it('first sync reads the loans, an unchanged second sync reads 1, a change is picked up with one document', async () => {
    const store = kv();
    await signInAs('alice@college.edu');
    const req = await repo.submitBorrowRequest(book, 'STU-1', 'Alice');
    await signInAs('admin@college.edu');
    const loan = (await repo.approveBorrowRequest(req.id))!;

    await signInAs('alice@college.edu');
    resetReads();
    const first = await syncMyLoans(aliceUid, { kv: store });
    expect(first.full).toBe(true);
    expect(first.loans.map((l) => l.loanId)).toEqual([loan.loanId]);
    expect(first.loans[0].dueAtTs?.seconds).toBeGreaterThan(0); // written by the approve transaction
    expect(first.loans[0].updatedAt?.seconds).toBeGreaterThan(0);
    expect(readStats().byCollection.loans).toBe(1);

    resetReads();
    const second = await syncMyLoans(aliceUid, { kv: store });
    expect(second.fetched).toBe(0);
    expect(billed(readStats().docs)).toBe(1);
    expect(second.loans.length).toBe(1);

    // free rules: the borrower's return request stamps updatedAt (this write would be denied without the rule branch)
    await repo.submitReturnRequest(loan.loanId);
    resetReads();
    const third = await syncMyLoans(aliceUid, { kv: store });
    expect(third.fetched).toBe(1);
    expect(third.loans[0].status).toBe('return_pending');
    expect(readStats().byCollection.loans).toBe(1);

    await signInAs('admin@college.edu');
    const [ret] = await repo.getPendingReturnRequests();
    expect(await repo.confirmReturnRequest(ret.id, 'Desk')).toBe(true);
    await signInAs('alice@college.edu');
    const fourth = await syncMyLoans(aliceUid, { kv: store });
    expect(fourth.fetched).toBe(1);
    expect(fourth.loans[0].status).toBe('returned');
  });
});
