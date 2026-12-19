import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  runTransaction,
  writeBatch,
  deleteField
} from 'firebase/firestore';
import { db } from '../config/firebase';
import {
  Book,
  BookCopy,
  BookInput,
  BookHistoryEntry,
  BookOwner,
  BookReview,
  Category,
  LayoutConfig,
  ActiveRequest,
  StudentLoan,
  IBookRepository,
  ILendingRepository
} from '../types';
import {
  buildCopyPrefixFromTitle,
  generateCopiesForBook,
  generateNextBookId,
  getSmallestAvailableCopy,
  resolveBookAndCopy
} from '../utils/bookId';
import { AuthService } from './authService';
import { CacheService } from './cacheService';

import mockLayout from '../../assets/data/layout.json';
import mockCategories from '../../assets/data/categories.json';
import mockBooks from '../../assets/data/books.json';

const BOOKS_COL = 'books';
const BOOK_LOCATIONS_COL = 'bookLocations';
const REQUESTS_COL = 'activeRequests';
const LOANS_COL = 'loans';

let seedPromise: Promise<void> | null = null;

async function ensureBooksSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const snap = await getDocs(collection(db, BOOKS_COL));
      if (snap.empty) {
        const batch = writeBatch(db);
        for (const rawBook of mockBooks as Book[]) {
          const ref = doc(db, BOOKS_COL, rawBook.id);
          batch.set(ref, {
            id: rawBook.id,
            title: rawBook.title,
            author: rawBook.author,
            category: rawBook.category,
            shelfId: rawBook.shelfId,
            status: rawBook.status || 'on_shelf',
            totalQuantity: rawBook.totalQuantity || 1,
            availableCount: rawBook.availableCount ?? (rawBook.totalQuantity || 1),
            copies: rawBook.copies || [],
            description: rawBook.description || '',
            currentOwner: rawBook.currentOwner ?? null,
            history: rawBook.history || [],
            ratings: rawBook.ratings || [],
            averageRating: rawBook.averageRating ?? 0,
            ratingsCount: rawBook.ratingsCount ?? 0
          });
        }
        await batch.commit();
      }
    } catch (err) {
      console.warn('Firestore initial seed skipped or failed:', err);
      seedPromise = null;
    }
  })();

  return seedPromise;
}

/**
 * Cloud Firestore implementation of IBookRepository.
 */
export class FirestoreBookRepository implements IBookRepository {
  private cachedBooks: Book[] = [];
  private locationMap = new Map<string, string>();

  private mergeLocations(list: Book[]): Book[] {
    if (this.locationMap.size === 0) return list;
    return list.map((b) => {
      const locShelf = this.locationMap.get(b.id);
      return locShelf ? { ...b, shelfId: locShelf } : b;
    });
  }

  subscribeToBooks(listener: (books: Book[]) => void): () => void {
    ensureBooksSeeded();
    // Instant local-first emission from AsyncStorage cache (or bundled books.json fallback)
    CacheService.getCachedBooks().then((cached) => {
      if (cached && cached.length > 0 && this.cachedBooks.length === 0) {
        this.cachedBooks = cached;
        listener(cached);
      } else if (this.cachedBooks.length === 0) {
        const bundled = mockBooks as Book[];
        this.cachedBooks = bundled;
        listener(bundled);
      }
    });

    const unsubBooks = onSnapshot(
      collection(db, BOOKS_COL),
      (snapshot) => {
        const rawList = snapshot.docs.map((d) => ({ ...(d.data() as Book), id: d.id }));
        this.cachedBooks = this.mergeLocations(rawList);
        CacheService.setCachedBooks(this.cachedBooks);
        listener(this.cachedBooks);
      },
      (err) => {
        console.warn('Firestore books snapshot error:', err);
      }
    );
    const unsubLocs = onSnapshot(
      collection(db, BOOK_LOCATIONS_COL),
      (snapshot) => {
        const nextMap = new Map<string, string>();
        snapshot.docs.forEach((d) => {
          const data = d.data() as { titleId?: string; shelfId?: string };
          if (data.shelfId) nextMap.set(data.titleId || d.id, data.shelfId);
        });
        this.locationMap = nextMap;
        if (this.cachedBooks.length > 0) {
          this.cachedBooks = this.mergeLocations(this.cachedBooks);
          CacheService.setCachedBooks(this.cachedBooks);
          listener(this.cachedBooks);
        }
      },
      (err) => {
        console.warn('Firestore bookLocations snapshot error:', err);
      }
    );
    return () => {
      unsubBooks();
      unsubLocs();
    };
  }

  async getLayout(): Promise<LayoutConfig> {
    const cached = await CacheService.getCachedLayout();
    if (cached) return cached;
    const layout = mockLayout as LayoutConfig;
    CacheService.setCachedLayout(layout);
    return layout;
  }

  async getCategories(): Promise<Category[]> {
    return mockCategories as Category[];
  }

  async getBooks(category?: string, shelfId?: string): Promise<Book[]> {
    // Cache-first check with meta/versions guard
    const [cached, localVer, remoteVer] = await Promise.all([
      CacheService.getCachedBooks(),
      CacheService.getLocalVersions(),
      CacheService.getRemoteVersions()
    ]);

    if (
      cached &&
      cached.length > 0 &&
      (!remoteVer || remoteVer.booksVersion <= localVer.booksVersion)
    ) {
      this.cachedBooks = cached;
      let filtered = cached;
      if (category) {
        filtered = filtered.filter((b) => b.category.toLowerCase() === category.toLowerCase());
      }
      if (shelfId) {
        filtered = filtered.filter((b) => b.shelfId === shelfId);
      }
      return filtered;
    }

    try {
      await ensureBooksSeeded();
      const [booksSnap, locsSnap] = await Promise.all([
        getDocs(collection(db, BOOKS_COL)),
        getDocs(collection(db, BOOK_LOCATIONS_COL))
      ]);
      const nextMap = new Map<string, string>();
      locsSnap.docs.forEach((d) => {
        const data = d.data() as { titleId?: string; shelfId?: string };
        if (data.shelfId) nextMap.set(data.titleId || d.id, data.shelfId);
      });
      this.locationMap = nextMap;

      let list = this.mergeLocations(
        booksSnap.docs.map((d) => ({ ...(d.data() as Book), id: d.id }))
      );
      this.cachedBooks = list;
      await CacheService.setCachedBooks(list);
      if (remoteVer) {
        await CacheService.setLocalVersions({ booksVersion: remoteVer.booksVersion });
      }

      if (category) {
        list = list.filter((b) => b.category.toLowerCase() === category.toLowerCase());
      }
      if (shelfId) {
        list = list.filter((b) => b.shelfId === shelfId);
      }
      return list;
    } catch {
      // Offline fallback
      const fallback = cached && cached.length > 0 ? cached : (mockBooks as Book[]);
      this.cachedBooks = fallback;
      return fallback;
    }
  }

  async getBookById(id: string): Promise<Book | null> {
    const trimmed = id.trim();
    if (!trimmed) return null;

    if (!trimmed.includes('/')) {
      const exactRef = doc(db, BOOKS_COL, trimmed);
      const exactSnap = await getDoc(exactRef);
      if (exactSnap.exists()) {
        return { ...(exactSnap.data() as Book), id: exactSnap.id };
      }
    }

    // Fallback: match either Title ID (case-insensitive) or individual Copy ID (e.g. "T0001-2")
    const all = this.cachedBooks.length > 0 ? this.cachedBooks : await this.getBooks();
    const resolved = resolveBookAndCopy(all, trimmed);
    return resolved ? resolved.book : null;
  }

  async addBook(input: BookInput): Promise<Book> {
    const existing = await this.getBooks();
    const qty = Math.max(1, input.quantity || 1);
    const shelfLayout = (mockLayout as LayoutConfig).items.find(
      (it) => it.type === 'shelf' && (it.shelfId === input.shelfId || it.id === input.shelfId)
    );
    const maxShelfBooks = (shelfLayout && shelfLayout.type === 'shelf' ? shelfLayout.maxBooks : 50) || 50;
    const currentShelfPhysical = existing
      .filter((b) => b.shelfId === input.shelfId)
      .reduce((sum, b) => sum + (b.totalQuantity || b.copies?.length || 1), 0);

    if (currentShelfPhysical + qty > maxShelfBooks) {
      throw new Error(
        `Shelf capacity exceeded (${currentShelfPhysical}/${maxShelfBooks} physical copies used).`
      );
    }

    const newId = generateNextBookId(existing, input.shelfId);
    const basePrefix = buildCopyPrefixFromTitle(input.title, newId);
    const usedPrefixes = new Set(
      existing.flatMap((b) =>
        (b.copies || []).map((c) => c.copyId.replace(/-\d+$/, '').toUpperCase())
      )
    );
    const finalPrefix = usedPrefixes.has(basePrefix.toUpperCase())
      ? `${basePrefix}-${newId.replace(/[^A-Z0-9]/gi, '').slice(-3)}`
      : basePrefix;

    const copies = generateCopiesForBook(finalPrefix, qty);

    const newBook: Book = {
      id: newId,
      title: input.title,
      author: input.author,
      category: input.category,
      shelfId: input.shelfId,
      status: 'on_shelf',
      totalQuantity: qty,
      availableCount: qty,
      copies,
      description: input.description || '',
      currentOwner: null,
      history: [],
      ratings: [],
      averageRating: 0,
      ratingsCount: 0
    };

    await Promise.all([
      setDoc(doc(db, BOOKS_COL, newId), newBook),
      setDoc(doc(db, BOOK_LOCATIONS_COL, newId), {
        titleId: newId,
        shelfId: input.shelfId,
        updatedAt: new Date().toISOString()
      })
    ]);
    return newBook;
  }

  async updateBookLocation(titleId: string, shelfId: string): Promise<void> {
    await setDoc(
      doc(db, BOOK_LOCATIONS_COL, titleId),
      {
        titleId,
        shelfId,
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
  }

  async updateBook(id: string, input: BookInput): Promise<Book> {
    const ref = doc(db, BOOKS_COL, id);
    await Promise.all([
      updateDoc(ref, {
        title: input.title,
        author: input.author,
        category: input.category,
        shelfId: input.shelfId,
        description: input.description || ''
      }),
      this.updateBookLocation(id, input.shelfId)
    ]);
    const updated = await getDoc(ref);
    if (!updated.exists()) throw new Error('Book not found');
    return { ...(updated.data() as Book), id: updated.id };
  }

  async updateBookStatus(
    id: string,
    status: Book['status'],
    unavailableUntil?: string,
    currentOwner?: Book['currentOwner'],
    historyEntry?: BookHistoryEntry
  ): Promise<Book> {
    const ref = doc(db, BOOKS_COL, id);
    const updatedBook = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Book not found');

      const current = snap.data() as Book;
      const history = [...(current.history || [])];

      if (historyEntry) {
        const idx = history.findIndex((h) => h.loanId === historyEntry.loanId);
        if (idx >= 0) {
          history[idx] = { ...history[idx], ...historyEntry };
        } else {
          history.unshift(historyEntry);
        }
      }

      const patch: Record<string, any> = {
        status,
        history,
        unavailableUntil: unavailableUntil ?? deleteField()
      };
      if (currentOwner !== undefined) {
        patch.currentOwner = currentOwner;
      }

      tx.update(ref, patch);
      return {
        ...current,
        id: snap.id,
        status,
        unavailableUntil,
        currentOwner: currentOwner !== undefined ? currentOwner : current.currentOwner,
        history
      } as Book;
    });

    return updatedBook;
  }

  async addOrUpdateBookReview(
    bookId: string,
    review: {
      studentId: string;
      studentName: string;
      rating: number;
      comment: string;
    }
  ): Promise<Book> {
    const ref = doc(db, BOOKS_COL, bookId);
    const updatedBook = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Book not found');

      const current = snap.data() as Book;
      const existingRatings: BookReview[] = Array.isArray(current.ratings)
        ? [...current.ratings]
        : [];

      const entry: BookReview = {
        id: `REV-${review.studentId}-${Date.now()}`,
        studentId: review.studentId,
        studentName: review.studentName,
        rating: Math.min(5, Math.max(1, Math.round(review.rating))),
        comment: review.comment.trim(),
        createdAt: new Date().toISOString(),
        moderationStatus: 'pending'
      };

      const existingIdx = existingRatings.findIndex(
        (r) => r.studentId === review.studentId
      );
      if (existingIdx >= 0) {
        existingRatings[existingIdx] = entry;
      } else {
        existingRatings.unshift(entry);
      }

      const ratingsCount = existingRatings.length;
      const averageRating =
        ratingsCount > 0
          ? Number(
              (
                existingRatings.reduce((sum, r) => sum + r.rating, 0) / ratingsCount
              ).toFixed(1)
            )
          : 0;

      tx.update(ref, {
        ratings: existingRatings,
        averageRating,
        ratingsCount
      });

      return {
        ...current,
        id: snap.id,
        ratings: existingRatings,
        averageRating,
        ratingsCount
      } as Book;
    });

    return updatedBook;
  }

  async deleteBook(id: string): Promise<void> {
    const ref = doc(db, BOOKS_COL, id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Book;
      const hasOut = (data.copies || []).some((c) => c.status !== 'on_shelf');
      if (hasOut || data.status !== 'on_shelf') {
        throw new Error('Cannot delete title while copies are borrowed or awaiting return.');
      }
    }
    await Promise.all([
      deleteDoc(ref),
      deleteDoc(doc(db, BOOK_LOCATIONS_COL, id))
    ]);
  }
}

/**
 * Cloud Firestore implementation of ILendingRepository with real-time onSnapshot
 * sync and atomic Firestore transactions across books, activeRequests, and loans.
 */
export class FirestoreLendingRepository implements ILendingRepository {
  private resolveStudentIdentity(studentId?: string, studentName?: string) {
    const current = AuthService.getCurrentUser();
    return {
      studentId: studentId || current?.studentId || 'STU-9921',
      studentName:
        studentName ||
        (current ? `${current.name} (${current.department})` : 'Student')
    };
  }

  subscribe(listener: () => void): () => void {
    const unsubReqs = onSnapshot(
      collection(db, REQUESTS_COL),
      () => listener(),
      (err) => console.warn('Firestore activeRequests listener error:', err)
    );
    const unsubLoans = onSnapshot(
      collection(db, LOANS_COL),
      () => listener(),
      (err) => console.warn('Firestore loans listener error:', err)
    );
    return () => {
      unsubReqs();
      unsubLoans();
    };
  }

  private computeBookRollup(copies: BookCopy[]) {
    const availableCount = copies.filter((c) => c.status === 'on_shelf').length;
    const status: Book['status'] =
      availableCount > 0
        ? 'on_shelf'
        : copies.some((c) => c.status === 'return_pending')
        ? 'return_pending'
        : 'borrowed';
    return { availableCount, status };
  }

  private async resolveParentBookId(
    bookIdOrCopyId: string,
    parentBookId?: string
  ): Promise<string | null> {
    if (parentBookId && !parentBookId.includes('/')) return parentBookId;
    if (!bookIdOrCopyId.includes('/')) {
      const direct = await getDoc(doc(db, BOOKS_COL, bookIdOrCopyId));
      if (direct.exists()) return direct.id;
    }
    const allSnap = await getDocs(collection(db, BOOKS_COL));
    const allBooks = allSnap.docs.map((d) => ({ ...(d.data() as Book), id: d.id }));
    const resolved = resolveBookAndCopy(allBooks, bookIdOrCopyId);
    return resolved ? resolved.book.id : null;
  }

  async submitBorrowRequest(
    book: Book,
    studentId?: string,
    studentName?: string,
    specificCopyId?: string
  ): Promise<ActiveRequest> {
    const identity = this.resolveStudentIdentity(studentId, studentName);

    const bookSnap = await getDoc(doc(db, BOOKS_COL, book.id));
    if (!bookSnap.exists()) {
      throw new Error('Book title no longer exists in catalog.');
    }
    const liveBook = { ...(bookSnap.data() as Book), id: bookSnap.id };

    const pendingSnap = await getDocs(
      query(
        collection(db, REQUESTS_COL),
        where('type', '==', 'borrow'),
        where('status', '==', 'pending')
      )
    );

    const allPending = pendingSnap.docs.map((d) => d.data() as ActiveRequest);
    const reservedCopyIds = new Set(allPending.map((r) => r.bookId.toUpperCase()));

    let targetCopy: BookCopy | null = null;
    const copies = liveBook.copies && liveBook.copies.length > 0
      ? liveBook.copies
      : [{ copyId: `${liveBook.id}-1`, status: liveBook.status, currentOwner: liveBook.currentOwner ?? null }];

    if (specificCopyId) {
      const match = copies.find(
        (c) => c.copyId.toUpperCase() === specificCopyId.trim().toUpperCase()
      );
      if (!match) {
        throw new Error(`Copy ${specificCopyId} does not belong to this book.`);
      }
      if (match.status !== 'on_shelf') {
        const nextAvail = getSmallestAvailableCopy(liveBook, reservedCopyIds);
        throw new Error(
          nextAvail
            ? `Copy ${match.copyId} is unavailable. Next available: ${nextAvail.copyId}`
            : `Copy ${match.copyId} is currently checked out.`
        );
      }
      const ownExisting = allPending.find(
        (r) => r.bookId.toUpperCase() === match.copyId.toUpperCase() && r.studentId === identity.studentId
      );
      if (ownExisting) return ownExisting;
      if (reservedCopyIds.has(match.copyId.toUpperCase())) {
        const nextAvail = getSmallestAvailableCopy(liveBook, reservedCopyIds);
        throw new Error(
          nextAvail
            ? `Copy ${match.copyId} is pending approval. Next available: ${nextAvail.copyId}`
            : `Copy ${match.copyId} already has a pending borrow request.`
        );
      }
      targetCopy = match;
    } else {
      targetCopy = getSmallestAvailableCopy(liveBook, reservedCopyIds);
      if (!targetCopy) {
        throw new Error('All copies of this book are currently borrowed or pending approval.');
      }
    }

    const reqId = `REQ-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;
    const today = new Date().toISOString().split('T')[0];

    const newReq: ActiveRequest = {
      id: reqId,
      type: 'borrow',
      bookId: targetCopy.copyId,
      parentBookId: liveBook.id,
      bookTitle: liveBook.title,
      bookAuthor: liveBook.author,
      category: liveBook.category,
      shelfId: liveBook.shelfId,
      studentId: identity.studentId,
      studentName: identity.studentName,
      requestDate: today,
      status: 'pending'
    };

    await setDoc(doc(db, REQUESTS_COL, reqId), newReq);
    return newReq;
  }

  async approveBorrowRequest(requestId: string): Promise<StudentLoan | null> {
    const reqRef = doc(db, REQUESTS_COL, requestId);
    const preReqSnap = await getDoc(reqRef);
    if (!preReqSnap.exists()) return null;
    const preReq = preReqSnap.data() as ActiveRequest;
    const parentId = await this.resolveParentBookId(preReq.bookId, preReq.parentBookId);
    if (!parentId) throw new Error('Cannot approve: parent book no longer exists.');

    const loan = await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) return null;

      const req = reqSnap.data() as ActiveRequest;
      if (req.status !== 'pending' || req.type !== 'borrow') return null;

      const bookRef = doc(db, BOOKS_COL, parentId);
      const bookSnap = await tx.get(bookRef);
      if (!bookSnap.exists()) {
        throw new Error('Cannot approve: book no longer exists.');
      }

      const bookData = bookSnap.data() as Book;
      const copies: BookCopy[] =
        bookData.copies && bookData.copies.length > 0
          ? [...bookData.copies]
          : [{ copyId: req.bookId, status: bookData.status, currentOwner: bookData.currentOwner ?? null }];

      const copyIdx = copies.findIndex(
        (c) => c.copyId.toUpperCase() === req.bookId.toUpperCase()
      );
      if (copyIdx === -1 || copies[copyIdx].status !== 'on_shelf') {
        throw new Error(`Cannot approve: copy ${req.bookId} is no longer available on the shelf.`);
      }

      const issueDate = new Date();
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 14);
      const formattedDueDate = dueDate.toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric'
      });
      const issuedIso = issueDate.toISOString().split('T')[0];
      const loanId = `LOAN-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;

      const owner: BookOwner = {
        studentId: req.studentId,
        studentName: req.studentName,
        borrowedDate: issuedIso,
        dueDate: formattedDueDate,
        loanId
      };

      copies[copyIdx] = {
        ...copies[copyIdx],
        status: 'borrowed',
        unavailableUntil: formattedDueDate,
        currentOwner: owner
      };

      const rollup = this.computeBookRollup(copies);
      const historyEntry: BookHistoryEntry = {
        loanId,
        studentId: req.studentId,
        studentName: req.studentName,
        borrowedDate: issuedIso,
        dueDate: formattedDueDate
      };

      const updatedHistory = [historyEntry, ...(bookData.history || [])];

      tx.update(bookRef, {
        copies,
        availableCount: rollup.availableCount,
        status: rollup.status,
        history: updatedHistory
      });

      tx.update(reqRef, {
        status: 'approved',
        loanId,
        dueDate: formattedDueDate
      });

      const newLoan: StudentLoan = {
        loanId,
        requestId: req.id,
        bookId: req.bookId,
        parentBookId: parentId,
        bookTitle: req.bookTitle,
        bookAuthor: req.bookAuthor,
        category: req.category,
        shelfId: req.shelfId,
        studentId: req.studentId,
        studentName: req.studentName,
        issueDate: issuedIso,
        dueDate: formattedDueDate,
        status: 'active',
        lateFeePerDay: '$1.00'
      };

      tx.set(doc(db, LOANS_COL, loanId), newLoan);
      return newLoan;
    });

    return loan;
  }

  async directIssueBook(
    book: Book,
    studentId: string,
    studentName: string,
    specificCopyId?: string
  ): Promise<StudentLoan> {
    const cleanStudentId = studentId.trim().toUpperCase();
    const cleanStudentName = studentName.trim() || cleanStudentId;
    const parentId = await this.resolveParentBookId(specificCopyId || book.id, book.id);
    if (!parentId) throw new Error('Book no longer exists in catalog.');

    const loan = await runTransaction(db, async (tx) => {
      const bookRef = doc(db, BOOKS_COL, parentId);
      const bookSnap = await tx.get(bookRef);
      if (!bookSnap.exists()) {
        throw new Error('Book no longer exists in catalog.');
      }

      const bookData = bookSnap.data() as Book;
      const copies: BookCopy[] =
        bookData.copies && bookData.copies.length > 0
          ? [...bookData.copies]
          : [{ copyId: `${parentId}-1`, status: bookData.status, currentOwner: bookData.currentOwner ?? null }];

      let copyIdx = -1;
      if (specificCopyId) {
        copyIdx = copies.findIndex((c) => c.copyId.toUpperCase() === specificCopyId.toUpperCase());
      } else {
        const smallest = getSmallestAvailableCopy({ ...bookData, copies });
        if (smallest) {
          copyIdx = copies.findIndex((c) => c.copyId === smallest.copyId);
        }
      }

      if (copyIdx === -1 || copies[copyIdx].status !== 'on_shelf') {
        throw new Error('No available copy on the shelf for this book.');
      }

      const targetCopyId = copies[copyIdx].copyId;
      const issueDate = new Date();
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 14);
      const formattedDueDate = dueDate.toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric'
      });
      const issuedIso = issueDate.toISOString().split('T')[0];
      const loanId = `LOAN-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;

      const owner: BookOwner = {
        studentId: cleanStudentId,
        studentName: cleanStudentName,
        borrowedDate: issuedIso,
        dueDate: formattedDueDate,
        loanId
      };

      copies[copyIdx] = {
        ...copies[copyIdx],
        status: 'borrowed',
        unavailableUntil: formattedDueDate,
        currentOwner: owner
      };

      const rollup = this.computeBookRollup(copies);
      const historyEntry: BookHistoryEntry = {
        loanId,
        studentId: cleanStudentId,
        studentName: cleanStudentName,
        borrowedDate: issuedIso,
        dueDate: formattedDueDate
      };

      tx.update(bookRef, {
        copies,
        availableCount: rollup.availableCount,
        status: rollup.status,
        history: [historyEntry, ...(bookData.history || [])]
      });

      const newLoan: StudentLoan = {
        loanId,
        requestId: 'DESK-2QR',
        bookId: targetCopyId,
        parentBookId: parentId,
        bookTitle: bookData.title,
        bookAuthor: bookData.author,
        category: bookData.category,
        shelfId: bookData.shelfId,
        studentId: cleanStudentId,
        studentName: cleanStudentName,
        issueDate: issuedIso,
        dueDate: formattedDueDate,
        status: 'active',
        lateFeePerDay: '$1.00'
      };

      tx.set(doc(db, LOANS_COL, loanId), newLoan);
      return newLoan;
    });

    return loan;
  }

  async approveMultipleBorrowRequests(requestIds: string[]): Promise<void> {
    for (const id of requestIds) {
      await this.approveBorrowRequest(id);
    }
  }

  async approveOneAndDeclineRest(
    keepRequestId: string,
    declineRequestIds: string[]
  ): Promise<void> {
    await this.approveBorrowRequest(keepRequestId);
    for (const id of declineRequestIds) {
      await this.declineBorrowRequest(id);
    }
  }

  async declineBorrowRequest(requestId: string): Promise<boolean> {
    const reqRef = doc(db, REQUESTS_COL, requestId);
    const snap = await getDoc(reqRef);
    if (!snap.exists()) return false;
    await updateDoc(reqRef, { status: 'rejected' });
    return true;
  }

  async submitReturnRequest(loanId: string): Promise<ActiveRequest | null> {
    const loanRef = doc(db, LOANS_COL, loanId);
    const preLoanSnap = await getDoc(loanRef);
    if (!preLoanSnap.exists()) return null;
    const preLoan = preLoanSnap.data() as StudentLoan;
    const parentId = await this.resolveParentBookId(preLoan.bookId, preLoan.parentBookId);

    const reqId = `REQ-${Date.now().toString().slice(-6)}`;
    const today = new Date().toISOString().split('T')[0];

    const createdReq = await runTransaction(db, async (tx) => {
      const loanSnap = await tx.get(loanRef);
      if (!loanSnap.exists()) return null;

      const loan = loanSnap.data() as StudentLoan;
      if (loan.status !== 'active') return null;

      if (parentId) {
        const bookRef = doc(db, BOOKS_COL, parentId);
        const bookSnap = await tx.get(bookRef);
        if (bookSnap.exists()) {
          const bookData = bookSnap.data() as Book;
          if (bookData.copies && bookData.copies.length > 0) {
            const copies = bookData.copies.map((c) =>
              c.copyId.toUpperCase() === loan.bookId.toUpperCase()
                ? { ...c, status: 'return_pending' as const }
                : c
            );
            const rollup = this.computeBookRollup(copies);
            tx.update(bookRef, {
              copies,
              availableCount: rollup.availableCount,
              status: rollup.status
            });
          } else {
            tx.update(bookRef, { status: 'return_pending' });
          }
        }
      }
      tx.update(loanRef, { status: 'return_pending' });

      const returnReq: ActiveRequest = {
        id: reqId,
        type: 'return',
        bookId: loan.bookId,
        parentBookId: parentId || undefined,
        bookTitle: loan.bookTitle,
        bookAuthor: loan.bookAuthor,
        category: loan.category,
        shelfId: loan.shelfId,
        studentId: loan.studentId,
        studentName: loan.studentName,
        requestDate: today,
        status: 'pending',
        loanId: loan.loanId,
        dueDate: loan.dueDate
      };

      tx.set(doc(db, REQUESTS_COL, reqId), returnReq);
      return returnReq;
    });

    return createdReq;
  }

  async confirmReturnRequest(requestId: string, adminName?: string): Promise<boolean> {
    const reqRef = doc(db, REQUESTS_COL, requestId);
    const preReqSnap = await getDoc(reqRef);
    if (!preReqSnap.exists()) return false;
    const preReq = preReqSnap.data() as ActiveRequest;
    const parentId = await this.resolveParentBookId(preReq.bookId, preReq.parentBookId);

    const approver = adminName || AuthService.getCurrentUser()?.name || 'Circulation Desk';
    const today = new Date().toISOString().split('T')[0];

    const result = await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) return false;

      const req = reqSnap.data() as ActiveRequest;
      if (req.status !== 'pending' || req.type !== 'return') return false;

      const bookRef = parentId ? doc(db, BOOKS_COL, parentId) : null;
      const bookSnap = bookRef ? await tx.get(bookRef) : null;

      const loanRef = req.loanId ? doc(db, LOANS_COL, req.loanId) : null;
      const loanSnap = loanRef ? await tx.get(loanRef) : null;
      const loanData = loanSnap?.exists() ? (loanSnap.data() as StudentLoan) : null;

      if (bookRef && bookSnap?.exists()) {
        const bookData = bookSnap.data() as Book;
        const history = [...(bookData.history || [])];
        const histIdx = history.findIndex((h) => h.loanId === req.loanId);
        const closedEntry: BookHistoryEntry = {
          loanId: req.loanId || '',
          studentId: req.studentId,
          studentName: req.studentName,
          borrowedDate: loanData?.issueDate || today,
          dueDate: req.dueDate || '',
          returnedDate: today,
          returnApprovedBy: approver
        };

        if (histIdx >= 0) {
          history[histIdx] = { ...history[histIdx], ...closedEntry };
        } else {
          history.unshift(closedEntry);
        }

        if (bookData.copies && bookData.copies.length > 0) {
          const copies: BookCopy[] = bookData.copies.map((c) => {
            if (c.copyId.toUpperCase() === req.bookId.toUpperCase()) {
              return { copyId: c.copyId, status: 'on_shelf', currentOwner: null };
            }
            return c;
          });
          const rollup = this.computeBookRollup(copies);
          tx.update(bookRef, {
            copies,
            availableCount: rollup.availableCount,
            status: rollup.status,
            history
          });
        } else {
          tx.update(bookRef, {
            status: 'on_shelf',
            unavailableUntil: deleteField(),
            currentOwner: null,
            history
          });
        }
      }

      if (loanRef && loanSnap?.exists()) {
        tx.update(loanRef, {
          status: 'returned',
          returnedDate: today,
          returnApprovedBy: approver
        });
      }

      tx.update(reqRef, { status: 'approved' });
      return true;
    });

    return result;
  }

  async declineReturnRequest(requestId: string): Promise<boolean> {
    const reqRef = doc(db, REQUESTS_COL, requestId);
    const preReqSnap = await getDoc(reqRef);
    if (!preReqSnap.exists()) return false;
    const preReq = preReqSnap.data() as ActiveRequest;
    const parentId = await this.resolveParentBookId(preReq.bookId, preReq.parentBookId);

    const result = await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) return false;

      const req = reqSnap.data() as ActiveRequest;
      const loanRef = req.loanId ? doc(db, LOANS_COL, req.loanId) : null;
      const loanSnap = loanRef ? await tx.get(loanRef) : null;

      if (loanRef && loanSnap?.exists()) {
        const loan = loanSnap.data() as StudentLoan;
        tx.update(loanRef, { status: 'active' });
        if (parentId) {
          const bookRef = doc(db, BOOKS_COL, parentId);
          const bookSnap = await tx.get(bookRef);
          if (bookSnap.exists()) {
            const bookData = bookSnap.data() as Book;
            if (bookData.copies && bookData.copies.length > 0) {
              const copies: BookCopy[] = bookData.copies.map((c) =>
                c.copyId.toUpperCase() === loan.bookId.toUpperCase()
                  ? { ...c, status: 'borrowed' }
                  : c
              );
              const rollup = this.computeBookRollup(copies);
              tx.update(bookRef, {
                copies,
                availableCount: rollup.availableCount,
                status: rollup.status
              });
            } else {
              tx.update(bookRef, { status: 'borrowed' });
            }
          }
        }
      }

      tx.update(reqRef, { status: 'rejected' });
      return true;
    });

    return result;
  }

  async getUserActiveLoans(studentId?: string): Promise<StudentLoan[]> {
    const sId = this.resolveStudentIdentity(studentId).studentId;
    const snap = await getDocs(
      query(collection(db, LOANS_COL), where('studentId', '==', sId), where('status', '==', 'active'))
    );
    return snap.docs.map((d) => d.data() as StudentLoan);
  }

  async getUserPendingReturns(studentId?: string): Promise<StudentLoan[]> {
    const sId = this.resolveStudentIdentity(studentId).studentId;
    const snap = await getDocs(
      query(
        collection(db, LOANS_COL),
        where('studentId', '==', sId),
        where('status', '==', 'return_pending')
      )
    );
    return snap.docs.map((d) => d.data() as StudentLoan);
  }

  async getUserBorrowingHistory(studentId?: string): Promise<StudentLoan[]> {
    const sId = this.resolveStudentIdentity(studentId).studentId;
    const snap = await getDocs(
      query(
        collection(db, LOANS_COL),
        where('studentId', '==', sId),
        where('status', '==', 'returned')
      )
    );
    return snap.docs.map((d) => d.data() as StudentLoan);
  }

  async getUserPendingBorrowRequests(studentId?: string): Promise<ActiveRequest[]> {
    const sId = this.resolveStudentIdentity(studentId).studentId;
    const snap = await getDocs(
      query(
        collection(db, REQUESTS_COL),
        where('studentId', '==', sId),
        where('type', '==', 'borrow'),
        where('status', '==', 'pending')
      )
    );
    return snap.docs.map((d) => d.data() as ActiveRequest);
  }

  async getRequestForBook(bookId: string): Promise<ActiveRequest | null> {
    const currentId = this.resolveStudentIdentity().studentId;
    const snap = await getDocs(
      query(
        collection(db, REQUESTS_COL),
        where('bookId', '==', bookId),
        where('status', '==', 'pending')
      )
    );
    const items = snap.docs.map((d) => d.data() as ActiveRequest);
    return items.find((r) => r.studentId === currentId) || items[0] || null;
  }

  async getPendingBorrowRequests(): Promise<ActiveRequest[]> {
    const snap = await getDocs(
      query(
        collection(db, REQUESTS_COL),
        where('type', '==', 'borrow'),
        where('status', '==', 'pending')
      )
    );
    return snap.docs.map((d) => d.data() as ActiveRequest);
  }

  async getPendingReturnRequests(): Promise<ActiveRequest[]> {
    const snap = await getDocs(
      query(
        collection(db, REQUESTS_COL),
        where('type', '==', 'return'),
        where('status', '==', 'pending')
      )
    );
    return snap.docs.map((d) => d.data() as ActiveRequest);
  }

  async getAllActiveRequests(): Promise<ActiveRequest[]> {
    const snap = await getDocs(collection(db, REQUESTS_COL));
    return snap.docs.map((d) => d.data() as ActiveRequest);
  }
}
