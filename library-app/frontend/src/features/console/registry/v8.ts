import type { FeatureRow } from '../types';

/** Rows of lane V8. The lane owns this file: flip status and add target when the screen exists. */
export const V8_ROWS: FeatureRow[] = [
  { id: 'roadmaps', host: 'student', target: 'explore:roadmaps', name: 'Roadmaps', phase: 'V8', status: 'not built', howToTry: 'Placeholder only (Coming in phase). Not built yet: roadmaps with book suggestions and gaps.' },
  { id: 'book-requests', host: 'student', target: 'explore:requests', name: 'Book requests', phase: 'V8', status: 'not built', howToTry: 'Placeholder only (Coming in phase). Not built yet: request a book the library lacks, vote.' }
];
