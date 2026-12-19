import { collection, getDocs } from 'firebase/firestore';
import { db } from '../config/firebase';
import { APP_CONFIG } from '../config/env';
import roadmapsData from '../../assets/data/roadmaps.json';
import { Book, CareerRoadmap, RoadmapMilestone } from '../types';
import { AuthService } from './authService';
import { CacheService } from './cacheService';

let builtInRoadmapsCache: CareerRoadmap[] = roadmapsData as CareerRoadmap[];
const listeners = new Set<() => void>();
let syncStarted = false;

function notify() {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  });
}

async function initAndSyncRoadmaps() {
  if (syncStarted) return;
  syncStarted = true;

  const cached = await CacheService.getCachedRoadmaps();
  if (cached && cached.length > 0) {
    builtInRoadmapsCache = cached;
    notify();
  }

  if (APP_CONFIG.DATA_PROVIDER !== 'firestore') return;

  try {
    const [localVer, remoteVer] = await Promise.all([
      CacheService.getLocalVersions(),
      CacheService.getRemoteVersions()
    ]);

    if (
      !cached ||
      !remoteVer ||
      remoteVer.roadmapsVersion > localVer.roadmapsVersion
    ) {
      const snap = await getDocs(collection(db, 'roadmaps'));
      if (!snap.empty) {
        const docs = snap.docs
          .map((d) => d.data() as CareerRoadmap & { order?: number })
          .sort((a, b) => (a.order || 999) - (b.order || 999));
        builtInRoadmapsCache = docs;
        await CacheService.setCachedRoadmaps(docs);
        if (remoteVer) {
          await CacheService.setLocalVersions({ roadmapsVersion: remoteVer.roadmapsVersion });
        }
        notify();
      }
    }
  } catch {
    // Offline fallback uses cached / bundled roadmaps.json
  }
}

export const RoadmapService = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    initAndSyncRoadmaps();
    return () => {
      listeners.delete(listener);
    };
  },

  getRoadmaps(): CareerRoadmap[] {
    initAndSyncRoadmaps();
    const custom = AuthService.getCurrentUser()?.customRoadmaps || [];
    return [...custom, ...builtInRoadmapsCache];
  },

  getRoadmapById(id?: string | null): CareerRoadmap | null {
    const list = this.getRoadmaps();
    if (!id) return list[0] || null;
    return list.find((r) => r.id === id) || list[0] || null;
  },

  /**
   * Matches library books to a milestone using its curated bookKeywords & topics.
   */
  getBooksForMilestone(milestone: RoadmapMilestone, allBooks: Book[]): Book[] {
    const keywords = [...milestone.bookKeywords, ...milestone.topics].map((k) =>
      k.toLowerCase()
    );
    const scored: { book: Book; hits: number }[] = [];

    for (const book of allBooks) {
      const haystack = `${book.title} ${book.category} ${(book.keyTopics || []).join(' ')} ${(book.subjectsServed || []).join(' ')}`.toLowerCase();
      let hits = 0;
      for (const kw of keywords) {
        if (haystack.includes(kw)) hits++;
      }
      if (hits > 0) {
        scored.push({ book, hits });
      }
    }

    return scored
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 4)
      .map((s) => s.book);
  }
};
