const mockMem = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async (k: string) => mockMem.get(k) ?? null, setItem: async (k: string, v: string) => void mockMem.set(k, v) }
}));
jest.mock('../../config/firebase', () => ({ db: {}, auth: { currentUser: { uid: 'u1' } } }));
const mockGetDoc = jest.fn();
jest.mock('firebase/firestore', () => ({ doc: jest.fn(() => ({})), getDoc: (...a: unknown[]) => mockGetDoc(...a) }));
jest.mock('../myLoans', () => ({ syncMyLoans: jest.fn() }));

import { syncMyLoans } from '../myLoans';
import { listMyNotifications, markNotificationRead } from '../notificationRepository';
import { getLeaderboard, getMyStats } from '../statsRepository';

const sync = syncMyLoans as jest.Mock;
const NOW = new Date('2026-12-12T04:00:00Z'); // 09:30 in India, 2026-12-12

describeEdition('free', 'notices and stats computed on the device', () => {
  beforeEach(() => {
    mockMem.clear();
    mockGetDoc.mockResolvedValue({ exists: () => false });
  });

  it('computes notices from synced loans, no Firestore write, and keeps read state on the device', async () => {
    sync.mockResolvedValue({ loans: [
      { loanId: 'A', status: 'active', bookTitle: 'Dune', dueAt: '2026-12-13' },
      { loanId: 'B', status: 'active', bookTitle: 'Emma', dueAt: '2026-12-10' }
    ] });
    const list = await listMyNotifications(NOW);
    expect(list.map((n) => n.id)).toEqual(['overdue:B:2026-12-10', 'due_soon:A:2026-12-13']);
    expect(list.every((n) => n.readAt === null)).toBe(true);
    await markNotificationRead('due_soon:A:2026-12-13', NOW);
    const again = await listMyNotifications(NOW);
    expect(again.find((n) => n.id === 'due_soon:A:2026-12-13')?.readAt).toBe(NOW.toISOString());
    expect(again.find((n) => n.id === 'overdue:B:2026-12-10')?.readAt).toBeNull();
  });

  it('uses config/rules for the reminder window when readable', async () => {
    mockGetDoc.mockResolvedValue({ exists: () => true, data: () => ({ reminderLeadDays: 3 }) });
    sync.mockResolvedValue({ loans: [{ loanId: 'A', status: 'active', bookTitle: 'Dune', dueAt: '2026-12-15' }] });
    expect((await listMyNotifications(NOW)).map((n) => n.type)).toEqual(['due_soon']);
  });

  it('stats come from the loans; no loans means no stats; the leaderboard is empty', async () => {
    sync.mockResolvedValue({ loans: [] });
    expect(await getMyStats()).toBeNull();
    sync.mockResolvedValue({ loans: [{ loanId: 'A', status: 'active', issueDate: '2026-12-10' }] });
    const s = await getMyStats();
    expect(s?.badges.map((b) => b.id)).toEqual(['first-borrow']);
    expect(await getLeaderboard()).toEqual([]);
  });
});
