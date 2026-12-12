import type { Lane } from './types';
import { placeholder } from './placeholder';

/** Lane V7 owns this file: replace the placeholder screens with the real lazy screens when they exist. */
export const LANE: Lane = {
  rows: [
    { key: 'reels', title: 'Reels', subtitle: 'Short swipe cards with soft sound.', testID: 'open-reels' }
  ],
  routes: {
    reels: { title: 'Reels', screen: placeholder('V7', 'Reels') }
  }
};
