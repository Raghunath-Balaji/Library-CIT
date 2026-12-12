import type { FeatureRow } from '../types';

/** Rows of lane V6. The lane owns this file: flip status and add target when the screen exists. */
export const V6_ROWS: FeatureRow[] = [
  { id: 'clubs', host: 'student', target: 'explore:clubs', name: 'Clubs', phase: 'V6', status: 'not built', howToTry: 'Placeholder only (Coming in phase). Not built yet: club pages, articles, podcasts, events.' },
  { id: 'tech-weekly', host: 'student', target: 'explore:techweekly', name: 'Tech Weekly', phase: 'V6', status: 'not built', howToTry: 'Placeholder only (Coming in phase). Not built yet: weekly issue and archive.' }
];
