import React, { Suspense } from 'react';
import { Text } from 'react-native';

const LazyComingIn = React.lazy(() => import('../ComingIn').then((m) => ({ default: m.ComingIn })));

/** A lazy "Coming in phase X" screen. Lanes drop this once their real screen exists. */
export const placeholder = (phase: string, name: string): React.ComponentType<any> => () => (
  <Suspense fallback={<Text className="p-4 text-slate-500">Loading...</Text>}>
    <LazyComingIn phase={phase} name={name} />
  </Suspense>
);
