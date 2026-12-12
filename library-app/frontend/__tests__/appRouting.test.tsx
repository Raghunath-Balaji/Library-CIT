import React from 'react';
import { cleanup, render } from '@testing-library/react-native';

let mockUser: unknown = null;
jest.mock('../global.css', () => ({}), { virtual: true });
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../src/screens/StudentMapScreen', () => ({ StudentMapScreen: () => require('react').createElement(require('react-native').Text, null, 'student') }));
jest.mock('../src/screens/AdminCatalogScreen', () => ({ AdminCatalogScreen: () => require('react').createElement(require('react-native').Text, null, 'admin') }));
jest.mock('../src/screens/AuthScreen', () => ({ AuthScreen: () => require('react').createElement(require('react-native').Text, null, 'auth') }));
jest.mock('../src/features/admin/cms/CmsShell', () => ({ CmsShell: () => require('react').createElement(require('react-native').Text, null, 'cms') }));
jest.mock('../src/services/authService', () => ({
  AuthService: { getCurrentUser: () => mockUser, subscribe: () => () => undefined, signOut: jest.fn() }
}));
import App from '../App';

afterEach(() => cleanup());

describe('App routing by role', () => {
  it.each([
    [null, 'auth'],
    [{ role: 'student' }, 'student'],
    [{ role: 'admin' }, 'admin'],
    [{ role: 'editor' }, 'cms'],
    [{ role: 'club_owner' }, 'cms']
  ])('%j shows %s', async (user, text) => {
    mockUser = user;
    const ui = await render(<App />);
    expect(ui.getByText(text as string)).toBeTruthy();
  });
});
