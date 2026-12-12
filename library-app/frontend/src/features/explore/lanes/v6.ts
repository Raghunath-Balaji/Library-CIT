import type { Lane } from './types';
import { placeholder } from './placeholder';

/** Lane V6 owns this file: replace the placeholder screens with the real lazy screens when they exist. */
export const LANE: Lane = {
  rows: [
    { key: 'clubs', title: 'Clubs', subtitle: 'Club pages, articles, podcasts and events.', testID: 'open-clubs' },
    { key: 'techweekly', title: 'Tech Weekly', subtitle: 'The weekly issue and archive.', testID: 'open-techweekly' }
  ],
  routes: {
    clubs: { title: 'Clubs', screen: placeholder('V6', 'Clubs') },
    techweekly: { title: 'Tech Weekly', screen: placeholder('V6', 'Tech Weekly') }
  }
};
