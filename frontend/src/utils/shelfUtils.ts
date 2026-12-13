import defaultLayout from '../../assets/data/layout.json';
import { LayoutConfig, ShelfItem } from '../types';

/**
 * Resolves an internal shelfId (e.g. "SH-CS-1") to its human-readable name
 * (e.g. "North Shelf 1").
 */
export function getReadableShelfName(
  shelfId?: string,
  layout?: LayoutConfig | null
): string {
  if (!shelfId) return 'Unknown Shelf';
  const items = layout?.items || (defaultLayout as LayoutConfig).items;
  const match = items.find(
    (it): it is ShelfItem =>
      it.type === 'shelf' && (it.shelfId === shelfId || it.id === shelfId)
  );
  return match?.title || match?.aisle || shelfId;
}

/**
 * Formats a shelf into a human-readable location label (e.g. "North Shelf 1").
 * Row parameter is kept optional for backward compatibility and ignored.
 */
export function formatShelfAndRow(
  shelfId?: string,
  _row?: number,
  layout?: LayoutConfig | null
): string {
  return getReadableShelfName(shelfId, layout);
}
