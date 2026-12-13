import { adminGet, adminSet, clearFirestore, createUser, signInAs } from '../../../tests/support/emulatorAuth';

jest.mock('../catalogRepository', () => ({ loadCatalog: async () => ({ titles: [{ id: 'T1', title: 'Clean Code' }] }) }));

import { createRequest, listMyRequests, listTopRequests, voteRequest } from '../requestRepository';
import { setRequestStatus } from '../roadmapAdminApi';
import { requestIdFor } from '../requestsFree';

// Free-edition requests are client transactions plus security rules; in the full edition the API does this.
(process.env.EXPO_PUBLIC_EDITION === 'full' ? describe.skip : describe)('book requests without a server (emulator)', () => {
  const users = ['alice', 'bob', 'carol', 'dave', 'erin', 'frank'].map((n) => `${n}@college.edu`);
  const uid: Record<string, string> = {};
  beforeAll(async () => {
    await createUser('admin@college.edu', { role: 'admin' });
    for (const u of users) uid[u] = (await createUser(u)).uid;
  });
  beforeEach(() => clearFirestore());

  it('creates a request with one vote, lists it as mine, and dedupes the same title into a vote', async () => {
    await signInAs(users[0]);
    const a = await createRequest({ title: '  Rust   in Action ', author: 'McNamara' });
    expect(a).toMatchObject({ duplicate: false, voteCount: 1 });
    const stored = await adminGet('bookRequests', a.id);
    expect(JSON.stringify(stored)).not.toContain(uid[users[0]]); // no document names the requester
    expect((await listMyRequests()).map((r) => r.title)).toEqual(['Rust in Action']);
    await signInAs(users[1]);
    const b = await createRequest({ title: 'rust in action' });
    expect(b).toMatchObject({ id: a.id, duplicate: true, voteCount: 2 });
    expect(await createRequest({ title: 'rust in action' })).toMatchObject({ duplicate: true, voteCount: 2 }); // second try is not a second vote
    expect((await listTopRequests())[0]).toMatchObject({ title: 'Rust in Action', voteCount: 2 });
    expect(await listMyRequests()).toEqual([]); // bob voted, he did not ask
  });

  it('refuses a title the library holds, a second vote, and bad input', async () => {
    await signInAs(users[0]);
    await expect(createRequest({ title: 'clean  CODE' })).rejects.toMatchObject({ code: 'already_in_library' });
    await expect(createRequest({ title: 'x' })).rejects.toMatchObject({ code: 'title_invalid' });
    const a = await createRequest({ title: 'Zig Handbook' });
    await expect(voteRequest(a.id)).rejects.toMatchObject({ code: 'already_voted' });
    await expect(voteRequest('nope-00000000')).rejects.toMatchObject({ code: 'request_not_found' });
  });

  it('5 new requests per day, the 6th is refused; 20 open requests at most', async () => {
    await signInAs(users[0]);
    for (let i = 1; i <= 5; i++) await createRequest({ title: `Book number ${i}` });
    await expect(createRequest({ title: 'Book number 6' })).rejects.toMatchObject({ code: 'rate_limited' });
    const me = uid[users[0]];
    // 20 ids already on the ledger from an earlier day: the 21st is refused client-side and by the rules
    const ids = Array.from({ length: 20 }, (_, i) => `old-${i}`);
    await adminPrivate(me, { ids, day: 1, dayCount: 0 });
    await expect(createRequest({ title: 'Book number 7' })).rejects.toMatchObject({ code: 'too_many_open_requests' });
  });

  it('concurrent votes from six students: the count is exact and nobody double counts', async () => {
    await signInAs(users[0]);
    const a = await createRequest({ title: 'Concurrent Topic' });
    for (let round = 1; round < users.length; round++) {
      await signInAs(users[round]);
      // the same signed-in student votes twice at once: exactly one counts
      const out = await Promise.allSettled([voteRequest(a.id), voteRequest(a.id)]);
      expect(out.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
      expect((out.find((o) => o.status === 'rejected') as PromiseRejectedResult).reason.code).toBe('already_voted');
    }
    expect((await adminGet('bookRequests', a.id)).voteCount).toBe(users.length);
  });

  it('only an admin sets the status; a closed request takes no more votes', async () => {
    await signInAs(users[0]);
    const a = await createRequest({ title: 'Closing Soon' });
    await expect(setRequestStatus(a.id, 'ordered')).rejects.toBeTruthy();
    await signInAs('admin@college.edu');
    await setRequestStatus(a.id, 'ordered', 'PO 12');
    await signInAs(users[1]);
    await expect(voteRequest(a.id)).rejects.toMatchObject({ code: 'request_not_open' });
    expect(requestIdFor('Closing Soon')).toBe(a.id);
  });
});

async function adminPrivate(uid: string, data: Record<string, unknown>) {
  await adminSet(`users/${uid}/private`, 'requests', data);
}
