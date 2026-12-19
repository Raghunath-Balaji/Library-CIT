import defaultLayout from '../../assets/data/layout.json';
import defaultCategories from '../../assets/data/categories.json';
import { Category, LayoutConfig, ShelfItem } from '../types';

export function getDepartmentColor(category?: string): string {
  if (!category) return '#9A5B25';
  const clean = category.trim().toLowerCase();
  const catList = defaultCategories as Category[];
  const found = catList.find(
    (c) =>
      c.name.toLowerCase() === clean ||
      c.description?.toLowerCase().includes(clean) ||
      clean.includes(c.name.toLowerCase())
  );
  if (found?.color) return found.color;

  const items = (defaultLayout as LayoutConfig).items;
  const shelfMatch = items.find(
    (it) => it.type === 'shelf' && it.category?.toLowerCase() === clean
  );
  return shelfMatch?.color || '#9A5B25';
}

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
