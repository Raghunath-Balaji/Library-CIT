import type { AppEnv } from './devLoginFlag';

/**
 * The dev-only test console. Only the exact string 'true' turns it on, and only in a development or preview
 * app env under __DEV__. Anything else (production, unset, release build) keeps it off.
 */
export function resolveTestConsole(input: {
  flag: string | undefined;
  appEnv: AppEnv;
  isDev: boolean;
}): { enabled: boolean; error?: string } {
  if (input.flag !== 'true') return { enabled: false };
  if (input.appEnv === 'production') {
    return { enabled: false, error: 'Test console flag is set in a production build; forcing it OFF.' };
  }
  if (!input.isDev) {
    return { enabled: false, error: 'Test console flag is set in a non-__DEV__ (release) build; forcing it OFF.' };
  }
  return { enabled: true };
}
