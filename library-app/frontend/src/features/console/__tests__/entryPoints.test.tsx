import fs from 'fs';
import path from 'path';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';

let mockConsoleOn = false;
const mockOpenProp: { current: ((t: string) => void) | null } = { current: null };
jest.mock('../../../config/env', () => ({
  APP_CONFIG: { get TEST_CONSOLE() { return mockConsoleOn; }, DATA_PROVIDER: 'mock', APP_ENV: 'development', BACKEND_URL: '', USE_EMULATORS: false }
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const stub = (name: string) => () => {
  const { Text: T } = require('react-native');
  return require('react').createElement(T, null, name);
};
jest.mock('../../../components/Map3DView', () => ({ Map3DView: stub('map') }));
jest.mock('../../../components/ShelfBooksModal', () => ({ ShelfBooksModal: () => null }));
jest.mock('../../../components/LibrarianModal', () => ({ LibrarianModal: () => null }));
jest.mock('../../../components/BottomNavBar', () => ({ BottomNavBar: () => null }));
jest.mock('../../../components/BookDetailModal', () => ({ BookDetailModal: () => null }));
jest.mock('../../../screens/CollectionsScreen', () => ({ CollectionsScreen: stub('collections') }));
jest.mock('../../../screens/QRScannerScreen', () => ({ QRScannerScreen: stub('scanner') }));
jest.mock('../../../screens/ProfileScreen', () => ({ ProfileScreen: stub('profile') }));
jest.mock('../../../hooks/useNotifications', () => ({ useNotifications: () => ({ unread: 0, items: [], loading: false, error: null, markRead: jest.fn(), reload: jest.fn() }) }));
jest.mock('../../../hooks/useCatalog', () => ({ useCatalog: () => ({ catalog: null }) }));
jest.mock('../../../hooks/useShelfBooks', () => ({ useShelfBooks: () => ({ books: [], loading: false }) }));
jest.mock('../../../services/pushRuntime', () => ({ registerPushForCurrentUser: () => Promise.resolve() }));
jest.mock('../../../services/api', () => ({ LibraryApiService: { getLayout: () => Promise.resolve({ items: [] }) } }));
jest.mock('../../../services/catalogRepository', () => ({ catalogToBooks: () => [] }));
jest.mock('../../../services/authService', () => ({
  AuthService: { getCurrentUser: () => ({ uid: 'u', email: 'raghu@college.edu', role: 'student' }) }
}));
jest.mock('../../lazy', () => ({
  LazyExploreStack: () => null,
  LazyNotificationsScreen: () => null,
  LazyTestConsole: (p: { onOpen: (t: string) => void }) => {
    mockOpenProp.current = p.onOpen;
    return require('react').createElement(require('react-native').Text, null, 'console-mounted');
  }
}));

import { StudentMapScreen } from '../../../screens/StudentMapScreen';
import { AdminProfileTab } from '../../../screens/admin/AdminProfileTab';

afterEach(() => cleanup());
const src = (rel: string) => fs.readFileSync(path.join(__dirname, '..', '..', '..', rel), 'utf8');

describe('test console entry points', () => {
  it('flag off: no button on the student map', async () => {
    mockConsoleOn = false;
    const ui = await render(<StudentMapScreen />);
    expect(ui.queryByTestId('open-console')).toBeNull();
    expect(ui.queryByText('Try features')).toBeNull();
    expect(ui.getByTestId('open-explore')).toBeTruthy();
  });

  it('flag on: the button shows and opens the console', async () => {
    mockConsoleOn = true;
    const ui = await render(<StudentMapScreen />);
    await fireEvent.press(ui.getByTestId('open-console'));
    expect(ui.getByText('console-mounted')).toBeTruthy();
  });

  it('admin profile: no row without the prop, one row with it', async () => {
    const base = { safeTopPadding: 10, currentAdmin: null, onOpenTerms: jest.fn(), onSignOut: jest.fn() };
    const off = await render(<AdminProfileTab {...base} />);
    expect(off.queryByText('Test console')).toBeNull();
    cleanup();
    const open = jest.fn();
    const on = await render(<AdminProfileTab {...base} onOpenConsole={open} />);
    await fireEvent.press(on.getByText('Test console'));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('release safety: console is only reached through the flag and the lazy chunk', () => {
    const student = src('screens/StudentMapScreen.tsx');
    const admin = src('screens/admin/AdminShell.tsx');
    for (const s of [student, admin]) {
      expect(s).not.toMatch(/from '[./]*\/?features\/console\/TestConsoleScreen'/);
      expect(s).toMatch(/LazyTestConsole/);
    }
    expect(student).toMatch(/APP_CONFIG\.TEST_CONSOLE \? \(\s*<Pressable\s+testID="open-console"/);
    expect(student).toMatch(/APP_CONFIG\.TEST_CONSOLE && consoleOpen/);
    expect(admin).toMatch(/onOpenConsole=\{APP_CONFIG\.TEST_CONSOLE \? /);
    expect(admin).toMatch(/APP_CONFIG\.TEST_CONSOLE && consoleOpen/);
  });
});
