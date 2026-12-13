import { isFree } from '../../../config/edition';
import type { FeatureRow } from '../types';
import { CORE_ROWS } from './core';
import { V6_ROWS } from './v6';
import { V7_ROWS } from './v7';
import { V8_ROWS } from './v8';
import { V9_ROWS } from './v9';
import { LATER_ROWS } from './later';
import { PARKED_ROWS } from './parked';

const PARKED_TEXT = 'Parked in the free edition: it needs a paid plan. See FUTURE.md for how to switch it on.';

/** The free edition shows parked features as `parked` rows with no screen to open. */
export function applyEdition(rows: FeatureRow[], free: boolean): FeatureRow[] {
  return rows.map((r) => (free && r.parkedInFree ? { ...r, status: 'parked' as const, howToTry: PARKED_TEXT, target: undefined, host: undefined } : r));
}

const ROWS: FeatureRow[] = [...CORE_ROWS, ...V6_ROWS, ...V7_ROWS, ...V8_ROWS, ...V9_ROWS, ...LATER_ROWS, ...PARKED_ROWS];
export const ALL_FEATURES: FeatureRow[] = applyEdition(ROWS, isFree());
