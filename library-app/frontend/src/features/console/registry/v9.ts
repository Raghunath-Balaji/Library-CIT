import type { FeatureRow } from '../types';

/** Rows of lane V9. The lane owns this file: flip status and add target when the screen exists. */
export const V9_ROWS: FeatureRow[] = [
  { id: 'assistant', host: 'student', target: 'explore:assistant', name: 'Assistant', phase: 'V9', status: 'not built', howToTry: 'Placeholder only (Coming in phase). Not built yet: the Librarian chat still uses local search only.' }
];
