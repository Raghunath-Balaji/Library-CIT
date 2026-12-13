import { Book, BookCopy } from '../types';

const sessionHighWaterMark = new Map<string, number>();

function normalizeShelfPrefix(shelfId: string): string {
  const cleaned = shelfId.trim().toUpperCase().replace(/^SH-/, '');
  const parts = cleaned.split('-').filter(Boolean);

  if (parts.length === 2 && /^\d+$/.test(parts[1])) {
    const paddedNum = parts[1].padStart(2, '0');
    return `LIB1:${parts[0]}${paddedNum}`;
  }

  return `LIB1:${cleaned.replace(/-/g, '') || 'GEN01'}`;
}

/**
 * Generates a collision-safe Master Book ID (e.g. "LIB1:CS01-1").
 */
export function generateNextBookId(existingBooks: Book[], shelfId: string): string {
  const shelfPrefix = normalizeShelfPrefix(shelfId);
  let maxSeq = sessionHighWaterMark.get(shelfPrefix) || 0;

  for (const book of existingBooks) {
    if (book.id.toUpperCase().startsWith(shelfPrefix)) {
      const trailingMatch = book.id.match(/-(\d+)$/);
      if (trailingMatch) {
        const copyNum = parseInt(trailingMatch[1], 10);
        if (copyNum > maxSeq) maxSeq = copyNum;
      }
    }
  }

  const existingIds = new Set(existingBooks.map((b) => b.id.toUpperCase()));
  let nextNum = maxSeq + 1;
  let candidateId = `${shelfPrefix}-${nextNum}`;

  while (existingIds.has(candidateId.toUpperCase())) {
    nextNum += 1;
    candidateId = `${shelfPrefix}-${nextNum}`;
  }

  sessionHighWaterMark.set(shelfPrefix, nextNum);
  return candidateId;
}

/**
 * Builds a clean copy code prefix from the book title (e.g. "CLEAN-CODE" or "CLRS").
 */
export function buildCopyPrefixFromTitle(title: string, fallbackId: string): string {
  const words = title
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !['THE', 'AND', 'OF', 'IN', 'TO', 'A', 'AN', 'FOR'].includes(w));

  if (words.length === 0) {
    return fallbackId.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8) || 'BOOK';
  }
  if (words.length === 1) {
    return words[0].slice(0, 8);
  }
  return words
    .slice(0, 3)
    .map((w) => w.slice(0, 4))
    .join('-');
}

/**
 * Generates N sequential Copy objects: "<PREFIX>-1", "<PREFIX>-2", ..., "<PREFIX>-N".
 */
export function generateCopiesForBook(
  prefix: string,
  quantity: number
): BookCopy[] {
  const count = Math.max(1, quantity);
  const copies: BookCopy[] = [];
  for (let i = 1; i <= count; i++) {
    copies.push({
      copyId: `${prefix}-${i}`,
      status: 'on_shelf',
      currentOwner: null
    });
  }
  return copies;
}

/**
 * Compares Copy IDs alphanumerically with numeric suffix awareness
 * so "X-2" always sorts before "X-10".
 */
export function compareCopyIds(a: string, b: string): number {
  const matchA = a.match(/^(.*)-(\d+)$/);
  const matchB = b.match(/^(.*)-(\d+)$/);
  if (matchA && matchB && matchA[1].toUpperCase() === matchB[1].toUpperCase()) {
    return parseInt(matchA[2], 10) - parseInt(matchB[2], 10);
  }
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Returns the alphanumerically smallest available copy for a book,
 * optionally excluding copy IDs that are already pending or in a user's cart.
 */
export function getSmallestAvailableCopy(
  book: Book,
  excludedCopyIds?: Set<string>
): BookCopy | null {
  const copies = book.copies && book.copies.length > 0
    ? book.copies
    : [
        {
          copyId: `${book.id}-1`,
          status: book.status,
          unavailableUntil: book.unavailableUntil,
          currentOwner: book.currentOwner ?? null
        }
      ];

  const available = copies
    .filter(
      (c) =>
        c.status === 'on_shelf' &&
        (!excludedCopyIds || !excludedCopyIds.has(c.copyId.toUpperCase()))
    )
    .sort((a, b) => compareCopyIds(a.copyId, b.copyId));

  return available[0] || null;
}

/**
 * Finds the parent Book and specific BookCopy matching a scanned Copy ID or Title ID.
 */
export function resolveBookAndCopy(
  books: Book[],
  scannedId: string,
  excludedCopyIds?: Set<string>
): { book: Book; copy: BookCopy | null } | null {
  const target = scannedId.trim().toUpperCase();
  if (!target) return null;

  // 1. Exact Copy ID match
  for (const book of books) {
    if (book.copies && book.copies.length > 0) {
      const copyMatch = book.copies.find((c) => c.copyId.toUpperCase() === target);
      if (copyMatch) {
        return { book, copy: copyMatch };
      }
    }
  }

  // 2. Match by Title ID or Book Title -> pick smallest available copy
  for (const book of books) {
    if (
      book.id.toUpperCase() === target ||
      book.title.trim().toUpperCase() === target
    ) {
      return {
        book,
        copy: getSmallestAvailableCopy(book, excludedCopyIds)
      };
    }
  }

  return null;
}
