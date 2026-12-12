import React from 'react';
import type { ExploreStackProps } from './explore/ExploreStack';
import type { NotificationsScreenProps } from './notifications/NotificationsScreen';
import type { TestConsoleProps } from './console/TestConsoleScreen';

/** Student feature screens load on first open, so the map's entry chunk stays small. Tests mock this module. */
export const LazyExploreStack: React.LazyExoticComponent<React.FC<ExploreStackProps>> = React.lazy(() =>
  import('./explore/ExploreStack').then((m) => ({ default: m.ExploreStack }))
);
export const LazyNotificationsScreen: React.LazyExoticComponent<React.FC<NotificationsScreenProps>> = React.lazy(() =>
  import('./notifications/NotificationsScreen').then((m) => ({ default: m.NotificationsScreen }))
);
export const LazyDashboardScreen: React.LazyExoticComponent<React.FC> = React.lazy(() =>
  import('./dashboard/DashboardScreen').then((m) => ({ default: m.DashboardScreen }))
);
/** Dev-only test console. Hosts mount it only when APP_CONFIG.TEST_CONSOLE is on. */
export const LazyTestConsole: React.LazyExoticComponent<React.FC<TestConsoleProps>> = React.lazy(() =>
  import('./console/TestConsoleScreen').then((m) => ({ default: m.TestConsoleScreen }))
);
