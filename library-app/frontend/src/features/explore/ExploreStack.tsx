import React, { Suspense } from 'react';
import { Text } from 'react-native';
import { SimpleStack } from '../nav/SimpleStack';
import { ExploreHome } from './ExploreHome';
import { LazyDashboardScreen } from '../lazy';
import { SearchScreen } from './SearchScreen';
import { TitleInfoScreen } from './TitleInfoScreen';
import { LANE_ROUTES } from './lanes';

const DashboardScreen: React.FC = () => (
  <Suspense fallback={<Text className="p-4 text-slate-500">Loading...</Text>}>
    <LazyDashboardScreen />
  </Suspense>
);

export interface ExploreStackProps {
  onExit: () => void;
  onShowOnMap: (section: string) => void;
  /** Where to start (the test console deep-links here); default is the Explore home. */
  initialRoute?: { name: string; params?: Record<string, any> };
}

export const ExploreStack: React.FC<ExploreStackProps> = ({ onExit, onShowOnMap, initialRoute }) => {
  const Title = React.useMemo(
    () => (p: { id: string }) => <TitleInfoScreen id={p.id} onShowOnMap={onShowOnMap} />,
    [onShowOnMap]
  );
  return (
    <SimpleStack
      initial={initialRoute ?? { name: 'home' }}
      screens={{
        home: ExploreHome,
        search: SearchScreen,
        title: Title,
        dashboard: DashboardScreen,
        ...Object.fromEntries(Object.entries(LANE_ROUTES).map(([k, r]) => [k, r.screen]))
      }}
      titles={{
        home: 'Explore',
        search: 'Search',
        title: 'Book',
        dashboard: 'My dashboard',
        ...Object.fromEntries(Object.entries(LANE_ROUTES).map(([k, r]) => [k, r.title]))
      }}
      onExit={onExit}
    />
  );
};
