import type { Lane } from './types';
import { placeholder } from './placeholder';

/** Lane V8 owns this file: replace the placeholder screens with the real lazy screens when they exist. */
export const LANE: Lane = {
  rows: [
    { key: 'roadmaps', title: 'Roadmaps', subtitle: 'Learning paths with book suggestions.', testID: 'open-roadmaps' },
    { key: 'requests', title: 'My requests', subtitle: 'Ask for a book the library lacks.', testID: 'open-requests' }
  ],
  routes: {
    roadmaps: { title: 'Roadmaps', screen: placeholder('V8', 'Roadmaps') },
    requests: { title: 'My requests', screen: placeholder('V8', 'My requests') }
  }
};
