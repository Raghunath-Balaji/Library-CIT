const mockGetToken = jest.fn();
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: {}, executionEnvironment: 'standalone' } }));
jest.mock('expo-device', () => ({ isDevice: true }));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: (...a: unknown[]) => mockGetToken(...a),
  AndroidImportance: { DEFAULT: 3 },
}));
jest.mock('../../config/firebase', () => ({ auth: {}, db: {} }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getDoc: jest.fn(), updateDoc: jest.fn() }));

import { registerPushForCurrentUser } from '../pushRuntime';

describeEdition('free', 'pushRuntime in the free edition', () => {
  it('never asks Expo for a push token', async () => {
    await expect(registerPushForCurrentUser()).resolves.toBe('unsupported_free_edition');
    expect(mockGetToken).not.toHaveBeenCalled();
  });
});
