import type { FeatureRow } from '../types';

/** Rows of lane Later. The lane owns this file: flip status and add target when the screen exists. */
export const LATER_ROWS: FeatureRow[] = [
  { id: 'reviews-moderation', name: 'Reviews moderation', phase: 'Later', status: 'not built', howToTry: 'Not built yet: helpful votes and hide or unhide a review.' }
];
