import roadmapsData from '../../assets/data/roadmaps.json';
import { Book, CareerRoadmap, RoadmapMilestone } from '../types';

export const RoadmapService = {
  getRoadmaps(): CareerRoadmap[] {
    return roadmapsData as CareerRoadmap[];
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
