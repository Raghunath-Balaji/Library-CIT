import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc, increment, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import {
  ActiveRequest,
  Book,
  CareerRoadmap,
  ExploreItem,
  LayoutConfig,
  StudentLoan
} from '../types';

export interface CatalogVersions {
  booksVersion: number;
  roadmapsVersion: number;
  exploreVersion: number;
  layoutVersion: number;
}

export interface CachedExploreBundle {
  items: ExploreItem[];
  ads: {
    id: string;
    badge: string;
    title: string;
    subtitle: string;
    ctaLabel: string;
    accentBg: string;
  }[];
}

export interface CachedStudentLendingState {
  activeLoans: StudentLoan[];
  pendingReturns: StudentLoan[];
  pendingBorrows: ActiveRequest[];
  history: StudentLoan[];
}

const KEYS = {
  META: '@cit_cache_meta_v1',
  BOOKS: '@cit_cache_books_v1',
  ROADMAPS: '@cit_cache_roadmaps_v1',
  EXPLORE: '@cit_cache_explore_v1',
  LAYOUT: '@cit_cache_layout_v1',
  LOANS_PREFIX: '@cit_cache_loans_v1_'
};

const DEFAULT_VERSIONS: CatalogVersions = {
  booksVersion: 0,
  roadmapsVersion: 0,
  exploreVersion: 0,
  layoutVersion: 0
};

async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore cache write errors
  }
}

export const CacheService = {
  async getLocalVersions(): Promise<CatalogVersions> {
    const stored = await readJson<Partial<CatalogVersions>>(KEYS.META);
    return { ...DEFAULT_VERSIONS, ...(stored || {}) };
  },

  async setLocalVersions(patch: Partial<CatalogVersions>): Promise<CatalogVersions> {
    const current = await this.getLocalVersions();
    const next = { ...current, ...patch };
    await writeJson(KEYS.META, next);
    return next;
  },

  async getRemoteVersions(timeoutMs = 3500): Promise<CatalogVersions | null> {
    try {
      const fetchPromise = getDoc(doc(db, 'meta', 'versions')).then((snap) =>
        snap.exists() ? ({ ...DEFAULT_VERSIONS, ...(snap.data() as Partial<CatalogVersions>) }) : null
      );
      const timeoutPromise = new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), timeoutMs)
      );
      return await Promise.race([fetchPromise, timeoutPromise]);
    } catch {
      return null;
    }
  },

  async bumpRemoteVersion(field: keyof CatalogVersions): Promise<void> {
    try {
      await setDoc(
        doc(db, 'meta', 'versions'),
        {
          [field]: increment(1),
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      );
    } catch {
      // Ignore offline version bump failures
    }
  },

  getCachedBooks(): Promise<Book[] | null> {
    return readJson<Book[]>(KEYS.BOOKS);
  },

  setCachedBooks(books: Book[]): Promise<void> {
    return writeJson(KEYS.BOOKS, books);
  },

  getCachedRoadmaps(): Promise<CareerRoadmap[] | null> {
    return readJson<CareerRoadmap[]>(KEYS.ROADMAPS);
  },

  setCachedRoadmaps(roadmaps: CareerRoadmap[]): Promise<void> {
    return writeJson(KEYS.ROADMAPS, roadmaps);
  },

  getCachedExplore(): Promise<CachedExploreBundle | null> {
    return readJson<CachedExploreBundle>(KEYS.EXPLORE);
  },

  setCachedExplore(bundle: CachedExploreBundle): Promise<void> {
    return writeJson(KEYS.EXPLORE, bundle);
  },

  getCachedLayout(): Promise<LayoutConfig | null> {
    return readJson<LayoutConfig>(KEYS.LAYOUT);
  },

  setCachedLayout(layout: LayoutConfig): Promise<void> {
    return writeJson(KEYS.LAYOUT, layout);
  },

  getCachedStudentLending(studentId: string): Promise<CachedStudentLendingState | null> {
    return readJson<CachedStudentLendingState>(`${KEYS.LOANS_PREFIX}${studentId}`);
  },

  setCachedStudentLending(studentId: string, state: CachedStudentLendingState): Promise<void> {
    return writeJson(`${KEYS.LOANS_PREFIX}${studentId}`, state);
  }
};
