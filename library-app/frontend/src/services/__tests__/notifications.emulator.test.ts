import { listMyNotifications, markNotificationRead } from '../notificationRepository';
import { adminGet, adminSet, clearFirestore, createUser, signInAs } from '../../../tests/support/emulatorAuth';

beforeAll(async () => {
  await createUser('alice@college.edu');
  await createUser('bob@college.edu');
});
beforeEach(() => clearFirestore());

const note = (uid: string, at: string, title: string) => ({ uid, type: 'due_soon', title, body: 'b', createdAt: at, readAt: null });

const full = process.env.EXPO_PUBLIC_EDITION === 'full';
(full ? it : it.skip)('lists only my notices, newest first, and marks one read', async () => {
  const { uid: a } = await signInAs('alice@college.edu');
  const { uid: b } = await createUser('bob2@college.edu');
  await adminSet('notifications', 'n1', note(a, '2026-12-10T04:00:00.000Z', 'old'));
  await adminSet('notifications', 'n2', note(a, '2026-12-12T04:00:00.000Z', 'new'));
  await adminSet('notifications', 'n3', note(b, '2026-12-12T05:00:00.000Z', 'not mine'));
  const mine = await listMyNotifications();
  expect(mine.map((n) => n.title)).toEqual(['new', 'old']);
  await markNotificationRead('n2', new Date('2026-12-12T06:00:00.000Z'));
  expect((await adminGet('notifications', 'n2')).readAt).toBe('2026-12-12T06:00:00.000Z');
  await expect(markNotificationRead('n3')).rejects.toBeTruthy(); // someone else's notice
});

(full ? it.skip : it)('free edition: notices are computed from my own loans only, and reading one writes nothing to Firestore', async () => {
  const { uid: a } = await signInAs('alice@college.edu');
  const b = (await createUser('bob2@college.edu')).uid;
  const day = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const loan = (id: string, uid: string, dueAt: string) => ({ loanId: id, studentUid: uid, status: 'active', bookTitle: id, dueAt, issueDate: day(-5), updatedAt: new Date() });
  await adminSet('loans', 'L1', loan('Late', a, day(-3)));
  await adminSet('loans', 'L2', loan('Soon', a, day(1)));
  await adminSet('loans', 'L3', loan('Far', a, day(20)));
  await adminSet('loans', 'L4', loan('NotMine', b, day(-3)));
  const mine = await listMyNotifications();
  expect(mine.map((n) => n.type)).toEqual(['overdue', 'due_soon']);
  expect(mine[0].body).toBe('"Late" is 3 day(s) overdue. Please return it.');
  await markNotificationRead(mine[0].id);
  expect((await listMyNotifications())[0].readAt).not.toBeNull();
  expect(await adminGet('notifications', mine[0].id)).toBeUndefined();
});
