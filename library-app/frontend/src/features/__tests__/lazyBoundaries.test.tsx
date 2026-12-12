import fs from 'fs';
import path from 'path';
import { LazyDashboardScreen, LazyExploreStack, LazyNotificationsScreen, LazyTestConsole } from '../lazy';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8');
const LAZY = Symbol.for('react.lazy');

describe('lazy boundaries (students never download these until they open them)', () => {
  it('exports React.lazy components', () => {
    for (const c of [LazyExploreStack, LazyNotificationsScreen, LazyDashboardScreen, LazyTestConsole]) {
      expect((c as unknown as { $$typeof: symbol }).$$typeof).toBe(LAZY);
    }
  });

  it('StudentMapScreen has no static import of Explore or Notices', () => {
    const src = read('screens/StudentMapScreen.tsx');
    expect(src).not.toMatch(/from '\.\.\/features\/explore\/ExploreStack'/);
    expect(src).not.toMatch(/from '\.\.\/features\/notifications\/NotificationsScreen'/);
    expect(src).toMatch(/LazyExploreStack/);
    expect(src).toMatch(/LazyNotificationsScreen/);
    expect(src).toMatch(/<Suspense/);
  });

  it('ExploreStack has no static import of the Dashboard', () => {
    const src = read('features/explore/ExploreStack.tsx');
    expect(src).not.toMatch(/from '\.\.\/dashboard\/DashboardScreen'/);
    expect(src).toMatch(/LazyDashboardScreen/);
    expect(src).toMatch(/<Suspense/);
  });
});
