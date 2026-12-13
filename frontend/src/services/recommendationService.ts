import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { APP_CONFIG } from '../config/env';
import { AuthService } from './authService';
import { ReadLaterService } from './readLaterService';
import { Book, CareerRoadmap, UserPreferences, UserProfile } from '../types';

const PREFS_COL = 'userPreferences';

type PrefListener = (prefs: UserPreferences) => void;

const listeners = new Set<PrefListener>();
const localPrefsMap = new Map<string, UserPreferences>();
let activeUnsub: (() => void) | null = null;
let subscribedSid: string | null = null;

function createEmptyPrefs(studentId: string): UserPreferences {
  return {
    studentId,
    topicWeights: {},
    moodWeights: {},
    likedIds: [],
    skippedIds: [],
    activeRoadmapId: null,
    completedRoadmapNodes: []
  };
}

function getSid(override?: string): string {
  return override || AuthService.getCurrentUser()?.studentId || 'STU-9921';
}

function notify(studentId: string) {
  const current = localPrefsMap.get(studentId) || createEmptyPrefs(studentId);
  listeners.forEach((cb) => {
    try {
      cb({ ...current });
    } catch (err) {
      console.warn('RecommendationService listener error:', err);
    }
  });
}

function ensureSubscription(studentId: string) {
  if (APP_CONFIG.DATA_PROVIDER !== 'firestore') return;
  if (subscribedSid === studentId && activeUnsub) return;

  if (activeUnsub) {
    activeUnsub();
    activeUnsub = null;
  }
  subscribedSid = studentId;

  activeUnsub = onSnapshot(
    doc(db, PREFS_COL, studentId),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<UserPreferences>;
        localPrefsMap.set(studentId, {
          ...createEmptyPrefs(studentId),
          ...data,
          studentId
        });
      } else if (!localPrefsMap.has(studentId)) {
        localPrefsMap.set(studentId, createEmptyPrefs(studentId));
      }
      notify(studentId);
    },
    (err) => console.warn('userPreferences snapshot error:', err)
  );
}

async function persistPrefs(prefs: UserPreferences) {
  localPrefsMap.set(prefs.studentId, prefs);
  notify(prefs.studentId);

  if (APP_CONFIG.DATA_PROVIDER === 'firestore') {
    try {
      await setDoc(
        doc(db, PREFS_COL, prefs.studentId),
        {
          ...prefs,
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Failed to persist userPreferences:', err);
    }
  }
}

function extractBookTopics(book: Book): string[] {
  const raw: string[] = [
    book.category,
    ...(book.keyTopics || []),
    ...(book.subjectsServed || []),
    ...book.title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3)
  ];
  return Array.from(new Set(raw.map((t) => t.trim().toLowerCase()).filter(Boolean)));
}

function applyWeightDelta(
  weights: Record<string, number>,
  keys: string[],
  delta: number
): Record<string, number> {
  const next = { ...weights };
  for (const k of keys) {
    next[k] = Number(((next[k] || 0) + delta).toFixed(2));
  }
  return next;
}

export const RecommendationService = {
  getPreferences(studentId?: string): UserPreferences {
    const sid = getSid(studentId);
    ensureSubscription(sid);
    return localPrefsMap.get(sid) || createEmptyPrefs(sid);
  },

  subscribe(listener: PrefListener, studentId?: string): () => void {
    const sid = getSid(studentId);
    ensureSubscription(sid);
    listeners.add(listener);
    listener(this.getPreferences(sid));

    const unsubAuth = AuthService.subscribe((user) => {
      const nextSid = user?.studentId || 'STU-9921';
      ensureSubscription(nextSid);
      listener(this.getPreferences(nextSid));
    });

    return () => {
      listeners.delete(listener);
      unsubAuth();
    };
  },

  async recordSwipeRight(book: Book): Promise<void> {
    const prefs = this.getPreferences();
    const topics = extractBookTopics(book);
    const moods = (book.moodTags || []).map((m) => m.toLowerCase());

    const next: UserPreferences = {
      ...prefs,
      topicWeights: applyWeightDelta(prefs.topicWeights, topics, 3),
      moodWeights: applyWeightDelta(prefs.moodWeights, moods, 3),
      likedIds: Array.from(new Set([book.id, ...prefs.likedIds])),
      skippedIds: prefs.skippedIds.filter((id) => id !== book.id)
    };

    if (!ReadLaterService.isSaved(book.id)) {
      ReadLaterService.toggle(book.id);
    }
    await persistPrefs(next);
  },

  async recordSwipeLeft(book: Book): Promise<void> {
    const prefs = this.getPreferences();
    const topics = extractBookTopics(book);
    const moods = (book.moodTags || []).map((m) => m.toLowerCase());

    const next: UserPreferences = {
      ...prefs,
      topicWeights: applyWeightDelta(prefs.topicWeights, topics, -1.5),
      moodWeights: applyWeightDelta(prefs.moodWeights, moods, -2),
      skippedIds: Array.from(new Set([book.id, ...prefs.skippedIds])).slice(0, 200)
    };
    await persistPrefs(next);
  },

  async resetSkipped(): Promise<void> {
    const prefs = this.getPreferences();
    await persistPrefs({ ...prefs, skippedIds: [] });
  },

  async setActiveRoadmap(roadmapId: string): Promise<void> {
    const prefs = this.getPreferences();
    await persistPrefs({ ...prefs, activeRoadmapId: roadmapId });
  },

  async toggleRoadmapNode(nodeId: string): Promise<void> {
    const prefs = this.getPreferences();
    const current = prefs.completedRoadmapNodes || [];
    const exists = current.includes(nodeId);
    const nextNodes = exists
      ? current.filter((id) => id !== nodeId)
      : [...current, nodeId];
    await persistPrefs({ ...prefs, completedRoadmapNodes: nextNodes });
  },

  /**
   * 3-Stage Hybrid Recommendation Scoring:
   * 1. Cold-Start Profile & Active Roadmap Match
   * 2. Content Similarity (topicWeights & moodWeights)
   * 3. Graph Boost (similarInLibrary) + Quality/Availability + 80/20 Exploration
   */
  getRecommendedBooks(
    books: Book[],
    user: UserProfile | null,
    prefs: UserPreferences,
    activeRoadmap?: CareerRoadmap | null
  ): Book[] {
    const skippedSet = new Set(prefs.skippedIds);
    const likedSet = new Set(prefs.likedIds);

    const candidates = books.filter((b) => !skippedSet.has(b.id) && !likedSet.has(b.id));
    const pool = candidates.length > 0 ? candidates : books;

    const likedSimilarIds = new Set<string>();
    for (const b of books) {
      if (likedSet.has(b.id) && b.similarInLibrary) {
        for (const sim of b.similarInLibrary) {
          likedSimilarIds.add(sim.title_id.toUpperCase());
        }
      }
    }

    const activeMilestoneTopics = new Set<string>();
    if (activeRoadmap) {
      const done = new Set(prefs.completedRoadmapNodes || []);
      const nextMilestone =
        activeRoadmap.milestones.find((m) => !done.has(m.id)) ||
        activeRoadmap.milestones[0];
      if (nextMilestone) {
        nextMilestone.topics.forEach((t) => activeMilestoneTopics.add(t.toLowerCase()));
      }
    }

    const userDept = (user?.department || '').toLowerCase();

    const scored = pool.map((book) => {
      let score = 0;

      // Stage 1: Department + Active Roadmap Fit
      if (userDept && book.category.toLowerCase().includes(userDept.split(' ')[0])) {
        score += 2.5;
      }
      const bookTopics = extractBookTopics(book);
      for (const t of bookTopics) {
        if (activeMilestoneTopics.has(t)) score += 3.0;
        // Stage 2: User Taste Vector overlap
        score += prefs.topicWeights[t] || 0;
      }
      for (const m of book.moodTags || []) {
        score += prefs.moodWeights[m.toLowerCase()] || 0;
      }

      // Stage 3: Graph Boost + Quality + Availability
      if (likedSimilarIds.has(book.id.toUpperCase())) {
        score += 2.5;
      }
      const avail =
        typeof book.availableCount === 'number'
          ? book.availableCount
          : book.status === 'on_shelf'
          ? 1
          : 0;
      if (avail > 0) score += 1.0;
      if (book.averageRating && book.averageRating > 0) {
        score += book.averageRating * 0.4;
      }

      return { book, score };
    });

    scored.sort((a, b) => b.score - a.score);

    // 80/20 Exploration mix: interleave 1 cross-category pick every 5 cards
    const topRanked = scored.map((s) => s.book);
    if (topRanked.length <= 5) return topRanked;

    const mixed: Book[] = [];
    const tail = topRanked.slice(Math.ceil(topRanked.length * 0.6));
    let tailIdx = 0;
    const used = new Set<string>();

    for (let i = 0; i < topRanked.length; i++) {
      if (i > 0 && i % 4 === 0 && tailIdx < tail.length) {
        while (tailIdx < tail.length && used.has(tail[tailIdx].id)) tailIdx++;
        if (tailIdx < tail.length) {
          mixed.push(tail[tailIdx]);
          used.add(tail[tailIdx].id);
          tailIdx++;
          continue;
        }
      }
      const b = topRanked[i];
      if (!used.has(b.id)) {
        mixed.push(b);
        used.add(b.id);
      }
    }

    return mixed;
  }
};
