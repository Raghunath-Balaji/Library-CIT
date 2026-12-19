export type BookStatus = 'on_shelf' | 'borrowed' | 'return_pending';

export interface BookOwner {
  studentId: string;
  studentName: string;
  borrowedDate: string;
  dueDate: string;
  loanId: string;
}

export interface BookHistoryEntry {
  loanId: string;
  studentId: string;
  studentName: string;
  borrowedDate: string;
  dueDate: string;
  returnedDate?: string;
  returnApprovedBy?: string;
}

export interface BookReview {
  id: string;
  studentId: string;
  studentName: string;
  rating: number; // 1..5
  comment: string;
  createdAt: string;
  moderationStatus?: 'pending' | 'approved' | 'flagged';
}

export interface BookCopy {
  copyId: string; // e.g. "CLRS-1", "CLRS-2"
  status: BookStatus;
  unavailableUntil?: string;
  currentOwner?: BookOwner | null;
}

export interface Book {
  id: string; // Title / Master ID, e.g. "LIB1:CS01"
  title: string;
  author: string;
  category: string;
  shelfId: string;
  row?: number; // Deprecated: shelves are no longer subdivided by row
  status: BookStatus; // 'on_shelf' if availableCount > 0, else 'borrowed' / 'return_pending'
  totalQuantity: number;
  availableCount: number;
  copies?: BookCopy[];
  description?: string;
  unavailableUntil?: string; // e.g. "Dec 09, 2026"
  currentOwner?: BookOwner | null;
  history?: BookHistoryEntry[];
  ratings?: BookReview[];
  averageRating?: number;
  ratingsCount?: number;
  hook?: string;
  moodTags?: string[];
  keyTopics?: string[];
  subjectsServed?: string[];
  difficulty?: 'Beginner' | 'Intermediate' | 'Advanced';
  similarInLibrary?: { title_id: string; title: string }[];
}

export interface UserPreferences {
  studentId: string;
  topicWeights: Record<string, number>;
  moodWeights: Record<string, number>;
  likedIds: string[];
  skippedIds: string[];
  activeRoadmapId?: string | null;
  completedRoadmapNodes?: string[];
  updatedAt?: string;
}

export interface RoadmapMilestone {
  id: string;
  title: string;
  description: string;
  level: 'Foundation' | 'Core' | 'Advanced';
  topics: string[];
  bookKeywords: string[];
  resources: { label: string; kind: 'Course' | 'Docs' | 'Practice'; url?: string }[];
}

export interface CareerRoadmap {
  id: string;
  title: string;
  subtitle: string;
  department: string;
  accentColor: string;
  milestones: RoadmapMilestone[];
}

export interface BookInput {
  title: string;
  author: string;
  category: string;
  shelfId: string;
  quantity?: number;
  row?: number;
  description?: string;
}

export interface ActiveRequest {
  id: string; // e.g. "REQ-1001"
  type: 'borrow' | 'return';
  bookId: string; // Copy ID, e.g. "CLRS-1"
  parentBookId?: string; // Master Title ID
  bookTitle: string;
  bookAuthor: string;
  category: string;
  shelfId: string;
  studentId: string;
  studentName: string;
  requestDate: string;
  status: 'pending' | 'approved' | 'rejected';
  loanId?: string;
  dueDate?: string;
}

export interface StudentLoan {
  loanId: string; // e.g. "LOAN-5001"
  requestId: string;
  bookId: string; // Copy ID, e.g. "CLRS-1"
  parentBookId?: string; // Master Title ID
  bookTitle: string;
  bookAuthor: string;
  category: string;
  shelfId: string;
  studentId: string;
  studentName: string;
  issueDate: string;
  dueDate: string;
  status: 'active' | 'return_pending' | 'returned';
  returnedDate?: string;
  returnApprovedBy?: string;
  lateFeePerDay?: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  shelfId: string;
  aisle?: string;
  description?: string;
}

export interface ShelfItem {
  id: string;
  type: 'shelf' | 'wall' | 'special' | 'desk';
  shelfId?: string;
  category?: string;
  aisle?: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rot?: number;
  facing?: 'north' | 'south' | 'east' | 'west';
  title: string;
  color?: string;
  maxBooks?: number;
}

export interface LayoutConfig {
  version: number;
  maxShelves: number;
  maxBooksPerShelf: number;
  floor: {
    id: string;
    w: number;
    d: number;
  };
  entrance: {
    x: number;
    z: number;
  };
  items: ShelfItem[];
}

// Backwards-compatibility aliases for legacy imports
export type LendingRequest = ActiveRequest;
export type BillReceipt = StudentLoan;

// ----------------------------------------------------------------------------
// Authentication & User Session Models (Firestore users/{uid} 1:1 Mirror)
// ----------------------------------------------------------------------------
export type UserRole = 'student' | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  studentId: string; // Student roll/campus ID or Staff ID (e.g. STU-9921)
  department: string;
  role: UserRole;
  createdAt: string;
  customRoadmaps?: CareerRoadmap[];
  roadmapTitleOverrides?: Record<string, string>;
}

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
  studentId?: string;
  department: string;
  role?: UserRole;
}

// ----------------------------------------------------------------------------
// Modular Repository Contracts (Local Mock Adapter <-> Firestore Adapter)
// ----------------------------------------------------------------------------
export interface IAuthRepository {
  getCurrentUser(): UserProfile | null;
  subscribe(listener: (user: UserProfile | null) => void): () => void;
  signInWithEmail(email: string, password: string): Promise<UserProfile>;
  registerWithEmail(input: RegisterInput): Promise<UserProfile>;
  signOut(): Promise<void>;
  switchRoleForDev?(role: UserRole): Promise<UserProfile | null>;
  saveCustomRoadmap?(roadmap: CareerRoadmap): Promise<UserProfile | null>;
  deleteCustomRoadmap?(roadmapId: string): Promise<UserProfile | null>;
  setRoadmapTitleOverride?(originalTitle: string, customTitle: string): Promise<UserProfile | null>;
}

export interface IBookRepository {
  subscribeToBooks(listener: (books: Book[]) => void): () => void;
  getLayout(): Promise<LayoutConfig>;
  getCategories(): Promise<Category[]>;
  getBooks(category?: string, shelfId?: string): Promise<Book[]>;
  getBookById(id: string): Promise<Book | null>;
  addBook(input: BookInput): Promise<Book>;
  updateBook(id: string, input: BookInput): Promise<Book>;
  updateBookLocation?(titleId: string, shelfId: string): Promise<void>;
  updateBookStatus(
    id: string,
    status: Book['status'],
    unavailableUntil?: string,
    currentOwner?: Book['currentOwner'],
    historyEntry?: BookHistoryEntry
  ): Promise<Book>;
  addOrUpdateBookReview(
    bookId: string,
    review: {
      studentId: string;
      studentName: string;
      rating: number;
      comment: string;
    }
  ): Promise<Book>;
  deleteBook(id: string): Promise<void>;
}

export interface ILendingRepository {
  subscribe(listener: () => void): () => void;
  submitBorrowRequest(
    book: Book,
    studentId?: string,
    studentName?: string,
    specificCopyId?: string
  ): Promise<ActiveRequest>;
  approveBorrowRequest(requestId: string): Promise<StudentLoan | null>;
  directIssueBook?(
    book: Book,
    studentId: string,
    studentName: string,
    specificCopyId?: string
  ): Promise<StudentLoan>;
  approveMultipleBorrowRequests?(requestIds: string[]): Promise<void>;
  approveOneAndDeclineRest?(keepRequestId: string, declineRequestIds: string[]): Promise<void>;
  declineBorrowRequest(requestId: string): Promise<boolean>;
  submitReturnRequest(loanId: string): Promise<ActiveRequest | null>;
  confirmReturnRequest(requestId: string, adminName?: string): Promise<boolean>;
  declineReturnRequest(requestId: string): Promise<boolean>;
  getUserActiveLoans(studentId?: string): Promise<StudentLoan[]>;
  getUserPendingReturns(studentId?: string): Promise<StudentLoan[]>;
  getUserBorrowingHistory(studentId?: string): Promise<StudentLoan[]>;
  getUserPendingBorrowRequests(studentId?: string): Promise<ActiveRequest[]>;
  getRequestForBook(bookId: string): Promise<ActiveRequest | null>;
  getPendingBorrowRequests(): Promise<ActiveRequest[]>;
  getPendingReturnRequests(): Promise<ActiveRequest[]>;
  getAllActiveRequests(): Promise<ActiveRequest[]>;
}

export type ExploreItemType = 'podcast' | 'blog';

export interface ExploreItem {
  id: string;
  type: ExploreItemType;
  title: string;
  clubName: string;
  author: string;
  publishedAt: string;
  durationOrReadTime: string;
  category: string;
  accentColor: string;
  summary: string;
  content: string[];
  highlights?: string[];
  featured?: boolean;
}


