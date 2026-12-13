// Edition flag. `free` (Firebase Spark, no billing, no paid models) is the default everywhere.
// `full` re-enables the parked paid paths listed in FUTURE.md. Unknown values fall back to free.
export type Edition = 'free' | 'full';

/** Pure parser (mirrored in app.config.ts; __tests__/appConfig.test.ts keeps them identical). */
export function parseEdition(raw: string | undefined): { edition: Edition; error?: string } {
  if (raw === undefined || raw === '' || raw === 'free') return { edition: 'free' };
  if (raw === 'full') return { edition: 'full' };
  return { edition: 'free', error: `Unknown EXPO_PUBLIC_EDITION ${JSON.stringify(raw)}; using free.` };
}

// Literal access so Expo inlines the value at build time.
const parsed = parseEdition(process.env.EXPO_PUBLIC_EDITION);
if (parsed.error) console.error(parsed.error);

export const EDITION: Edition = parsed.edition;
export const isFull = (): boolean => EDITION === 'full';
export const isFree = (): boolean => EDITION === 'free';
