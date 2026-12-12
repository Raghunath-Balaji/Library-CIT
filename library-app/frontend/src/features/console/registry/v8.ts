import type { FeatureRow } from '../types';

/** Rows of lane V8. The lane owns this file: flip status and add target when the screen exists. */
export const V8_ROWS: FeatureRow[] = [
  { id: 'roadmaps', name: 'Roadmaps', phase: 'V8', status: 'not built', howToTry: 'Not built yet: roadmaps with book suggestions and gaps.' },
  { id: 'book-requests', name: 'Book requests', phase: 'V8', status: 'not built', howToTry: 'Not built yet: request a book the library lacks, vote.' }
];
