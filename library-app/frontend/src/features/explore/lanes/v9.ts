import type { Lane } from './types';
import { placeholder } from './placeholder';

/** Lane V9 owns this file: replace the placeholder screens with the real lazy screens when they exist. */
export const LANE: Lane = {
  rows: [
    { key: 'assistant', title: 'Ask the librarian', subtitle: 'Questions answered from the library.', testID: 'open-assistant' }
  ],
  routes: {
    assistant: { title: 'Ask the librarian', screen: placeholder('V9', 'Ask the librarian') }
  }
};
