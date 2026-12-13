// Admin tool actions (publish, import, pack tools) are on by default in tests; tests of the deployed free app turn them off by mocking features/admin/cms/adminServer.
process.env.EXPO_PUBLIC_ADMIN_LOCAL = process.env.EXPO_PUBLIC_ADMIN_LOCAL ?? 'true';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// Edition helper: runs the block only for the edition under test (EXPO_PUBLIC_EDITION, default free).
(globalThis as any).describeEdition = (edition: 'free' | 'full', name: string, fn: () => void) => {
  const current = process.env.EXPO_PUBLIC_EDITION === 'full' ? 'full' : 'free';
  (current === edition ? describe : describe.skip)(`[${edition}] ${name}`, fn);
};
