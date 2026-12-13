// Frontend Configuration & Environment Extension
import { parseAppEnv, resolveDevQuickLogin } from './devLoginFlag';
import { resolveTestConsole } from './testConsoleFlag';

// Expo inlines only literal `process.env.EXPO_PUBLIC_X` accesses; do not use dynamic lookup.
const APP_ENV = parseAppEnv(process.env.EXPO_PUBLIC_APP_ENV);
const devLogin = resolveDevQuickLogin({
  flag: process.env.EXPO_PUBLIC_ALLOW_DEV_QUICK_LOGIN,
  appEnv: APP_ENV,
  isDev: typeof __DEV__ !== 'undefined' && __DEV__
});
if (devLogin.error) console.error(devLogin.error);
if (devLogin.warning) console.warn(devLogin.warning);
const testConsole = resolveTestConsole({
  flag: process.env.EXPO_PUBLIC_TEST_CONSOLE,
  appEnv: APP_ENV,
  isDev: typeof __DEV__ !== 'undefined' && __DEV__
});
if (testConsole.error) console.error(testConsole.error);

export type DataProviderType = 'mock' | 'firestore';

export const APP_CONFIG = {
  // Active persistence backend ('mock' for local JSON/memory, 'firestore' for live Firebase)
  DATA_PROVIDER: 'firestore' as DataProviderType,
  // Toggle between local mock JSON data and the live FastAPI backend when DATA_PROVIDER === 'mock'
  USE_MOCK_DATA: true,
  APP_ENV,
  // Quick demo account switches; only ever true in a development build running under __DEV__
  ALLOW_DEV_QUICK_LOGIN: devLogin.enabled,
  // Dev-only test console (entry button, admin row). Same fail-closed rules as dev quick-login.
  TEST_CONSOLE: testConsole.enabled,
  // Origin only (no /api suffix). Android emulator localhost default; use the LAN IP on real devices
  BACKEND_URL: process.env.EXPO_PUBLIC_BACKEND_URL || 'http://10.0.2.2:8000',
  // Free edition: true only in the admin web bundle served by backend/admin_local.py on the owner's computer.
  ADMIN_LOCAL: process.env.EXPO_PUBLIC_ADMIN_LOCAL === 'true',
  COLLEGE_DOMAIN: process.env.EXPO_PUBLIC_COLLEGE_DOMAIN || '',
  USE_EMULATORS: process.env.EXPO_PUBLIC_USE_EMULATORS === 'true',
  DEFAULT_MAX_SHELVES: 10,
  DEFAULT_MAX_BOOKS_PER_SHELF: 50,
  INITIAL_CATEGORIES: [
    "Computer Science",
    "Electronics",
    "Physics",
    "Mechanical Engineering",
    "Civil Engineering"
  ]
};
