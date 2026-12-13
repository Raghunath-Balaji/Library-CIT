// Port of backend/app/assistant/retrieve.py: in-house BM25 with field boosts and topic-alias expansion.
import type { Corpus, Doc } from './corpus';
import { tokenize } from './text';

const K1 = 1.2;
const B = 0.75;
const FIELDS = ['title', 'topics', 'authors', 'text'] as const;
const BOOSTS = [3.0, 2.0, 1.5, 1.0];
export const PER_TITLE = 3;
const TID = /\bT\d{4}\b/gi;
const CALLNO = /\b(\d{3}(?:\.\d+)?)\b/g;
const SEP = '\u0001';

export interface Hit {
  doc: Doc;
  score: number;
}

function fieldTokens(d: Doc): string[][] {
  return [tokenize(d.title), tokenize(d.topics.map((t) => t.replace(/-/g, ' ')).join(' ')), tokenize(d.authors), tokenize(d.text)];
}

export class Bm25Retriever {
  readonly docs: Doc[];
  private postings = new Map<string, Map<number, number[]>>();
  private lens: number[][] = [];
  private avg: number[];
  private aliases = new Map<string, string[]>();

  constructor(readonly corpus: Corpus) {
    this.docs = corpus.docs;
    const totals = [0, 0, 0, 0];
    this.docs.forEach((d, i) => {
      const fl = fieldTokens(d);
      this.lens.push(fl.map((v) => v.length));
      fl.forEach((toks, f) => {
        totals[f] += toks.length;
        for (const t of toks) {
          let byDoc = this.postings.get(t);
          if (!byDoc) this.postings.set(t, (byDoc = new Map()));
          let tfs = byDoc.get(i);
          if (!tfs) byDoc.set(i, (tfs = [0, 0, 0, 0]));
          tfs[f] += 1;
        }
      });
    });
    const n = Math.max(1, this.docs.length);
    this.avg = totals.map((t) => t / n || 1.0);
    for (const [slug, t] of corpus.topics) {
      const target = [...tokenize(slug.replace(/-/g, ' ')), ...tokenize(t.name || '')];
      const sorted = Array.from(new Set(target)).sort();
      for (const a of [...(t.aliases || []), t.name || '']) {
        const key = typeof a === 'string' ? tokenize(a, true) : [];
        if (key.length) this.aliases.set(key.join(SEP), sorted);
      }
    }
  }

  expand(query: string): string[] {
    const raw = tokenize(query, true);
    const toks = tokenize(query);
    const extra: string[] = [];
    const rawKey = SEP + raw.join(SEP) + SEP;
    for (const [key, target] of this.aliases) {
      if (rawKey.includes(SEP + key + SEP)) extra.push(...target);
    }
    return [...toks, ...extra.filter((t) => !toks.includes(t))];
  }

  private idf(t: string): number {
    const df = this.postings.get(t)?.size ?? 0;
    const n = this.docs.length;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  scoreAll(query: string, kinds?: Set<string>): Map<number, number> {
    const scores = new Map<number, number>();
    for (const t of this.expand(query)) {
      const idf = this.idf(t);
      for (const [i, tfs] of this.postings.get(t) ?? []) {
        if (kinds && !kinds.has(this.docs[i].kind)) continue;
        let s = 0;
        for (let f = 0; f < 4; f++) {
          const tf = tfs[f];
          if (!tf) continue;
          const norm = 1 - B + (B * this.lens[i][f]) / this.avg[f];
          s += (BOOSTS[f] * tf * (K1 + 1)) / (tf + K1 * norm);
        }
        scores.set(i, (scores.get(i) ?? 0) + idf * s);
      }
    }
    for (const m of (query || '').match(TID) ?? []) {
      const tid = m.toUpperCase();
      this.docs.forEach((d, i) => {
        if (d.kind === 'title' && d.titleId === tid && (!kinds || kinds.has(d.kind))) scores.set(i, (scores.get(i) ?? 0) + 1000);
      });
    }
    for (const m of (query || '').match(CALLNO) ?? []) {
      this.docs.forEach((d, i) => {
        const row = this.corpus.titles.get(d.titleId || '');
        if (d.kind === 'title' && row && (row.callNo || '').startsWith(m) && (!kinds || kinds.has(d.kind))) scores.set(i, (scores.get(i) ?? 0) + 500);
      });
    }
    return scores;
  }

  search(query: string, k = 8, kinds?: Set<string>): Hit[] {
    const ranked = [...this.scoreAll(query, kinds)].sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : this.docs[a[0]].id < this.docs[b[0]].id ? -1 : 1));
    return capPerTitle(ranked.filter(([, s]) => s > 0).map(([i, s]) => ({ doc: this.docs[i], score: s })), k);
  }
}

export function capPerTitle(hits: Hit[], k: number): Hit[] {
  const out: Hit[] = [];
  const per = new Map<string, number>();
  for (const h of hits) {
    const tid = h.doc.titleId;
    if (tid) {
      if ((per.get(tid) ?? 0) >= PER_TITLE) continue;
      per.set(tid, (per.get(tid) ?? 0) + 1);
    }
    out.push(h);
    if (out.length >= k) break;
  }
  return out;
}
