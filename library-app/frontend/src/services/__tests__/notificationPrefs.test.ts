const mockGetDoc = jest.fn();
const mockUpdateDoc = jest.fn();
jest.mock('../../config/firebase', () => ({ db: {}, auth: { currentUser: { uid: 'u1' } } }));
jest.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...p: string[]) => p.join('/'),
  getDoc: (...a: unknown[]) => mockGetDoc(...a),
  setDoc: jest.fn(),
  updateDoc: (...a: unknown[]) => mockUpdateDoc(...a)
}));
import { getNotificationPrefs, setNotificationPrefs } from '../statsRepository';

beforeEach(() => jest.clearAllMocks());

it('defaults both switches to on when the user doc has no prefs', async () => {
  mockGetDoc.mockResolvedValue({ exists: () => true, data: () => ({ name: 'A' }) });
  expect(await getNotificationPrefs()).toEqual({ push: true, email: true });
});

it('reads partial prefs with the missing key on', async () => {
  mockGetDoc.mockResolvedValue({ exists: () => true, data: () => ({ notificationPrefs: { push: false } }) });
  expect(await getNotificationPrefs()).toEqual({ push: false, email: true });
});

it('writes only notificationPrefs on the user doc', async () => {
  await setNotificationPrefs({ push: false, email: true });
  expect(mockUpdateDoc).toHaveBeenCalledWith('users/u1', { notificationPrefs: { push: false, email: true } });
});
