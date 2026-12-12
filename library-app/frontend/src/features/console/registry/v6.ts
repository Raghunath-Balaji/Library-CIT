import type { FeatureRow } from '../types';

/** Rows of lane V6. The lane owns this file: flip status and add target when the screen exists. */
export const V6_ROWS: FeatureRow[] = [
  { id: 'clubs', name: 'Clubs', phase: 'V6', status: 'not built', howToTry: 'Not built yet: club pages, articles, podcasts, events.' },
  { id: 'tech-weekly', name: 'Tech Weekly', phase: 'V6', status: 'not built', howToTry: 'Not built yet: weekly issue and archive.' }
];
