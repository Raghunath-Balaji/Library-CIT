// Port of backend/app/assistant/lexicon.py: gazetteers, typo repair and slot extraction with entity masking.
import type { Corpus, Json } from './corpus';
import { STOPWORDS, stem } from './text';

export const MASK: Record<string, string> = {
  title: 'booktitle', tid: 'bookid', topic: 'topicname', roadmap: 'roadmapname', stage: 'stagename',
  club: 'clubname', callno: 'callnumber', chapter_n: 'chapternum', week: 'weekid',
};

const TOK = /\d{3}\.\d+|t\d{4}\b|[a-z0-9]+(?:\+\+|#)?/g;
const CALL_CUES = new Set(['call', 'number', 'no', 'dewey', 'ddc', 'class', 'callno']);
const WEEK = /\b(\d{4})[- ]?w(\d{2})\b/;
const CHAPTER = /\b(?:chapter|chap|ch|unit)\.?\s*(\d{1,2})\b|\b(\d{1,2})(?:st|nd|rd|th)\s+chapter\b/;
const MAX_SPAN = 10;
export const FILLER: ReadonlySet<string> = new Set(
  ('good best recommend recommended suggest read learn study beginner beginners start starting guide intro textbook ' +
    'textbooks reference notes available hold held stock stocked buy purchase request titles title copy copies issue ' +
    'borrow shelf shelves located location see list more some few top new latest also please kindly sir madam anna ' +
    'university exam exams semester sem subject subjects syllabus anything something else related similar like ' +
    'available availability lendable lend lent issuable out in on the explain define describe meaning mean means ' +
    'difference between works work simply briefly').split(' '),
);
const SEP = '\u0001';

export const fold = (text: string | null | undefined): string => (text || '').normalize('NFKC').toLowerCase();
export const toks = (text: string | null | undefined): string[] => fold(text).match(TOK) ?? [];

/** Damerau-Levenshtein distance (adjacent swaps count 1), early exit above lim. */
export function lev(a: string, b: string, lim: number): number {
  let prev2: number[] | null = null;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(0);
    cur[0] = i;
    let mn = cur[0];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      if (cur[j] < mn) mn = cur[j];
    }
    if (mn > lim) return lim + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[prev.length - 1];
}

export function trigrams(w: string): Set<string> {
  const p = `^${w}$`;
  const out = new Set<string>();
  for (let i = 0; i < p.length - 2; i++) out.add(p.slice(i, i + 3));
  return out;
}

export interface Span {
  start: number;
  end: number; // exclusive
  kind: string; // title topic roadmap stage club tid callno
  value: Json;
  titles: string[];
  ents: [string, Json][];
}

export interface Slots {
  titleIds: string[];
  titleExact: boolean;
  topic: string | null;
  roadmap: string | null;
  stage: string | null;
  club: string | null;
  week: string | null;
  chapterN: number | null;
  callno: string | null;
  words: string[];
  topicWords: string[];
  terms: string[];
  masked: string;
  corrected: string;
  spans: Span[];
}

const emptySlots = (): Slots => ({
  titleIds: [], titleExact: false, topic: null, roadmap: null, stage: null, club: null, week: null, chapterN: null, callno: null,
  words: [], topicWords: [], terms: [], masked: '', corrected: '', spans: [],
});

const normKey = (text: string): string[] => toks(text).filter((t) => t !== 'books' && t !== 'book');
const keyOf = (parts: string[]): string => parts.join(SEP);
const uniq = <T,>(xs: T[]): T[] => Array.from(new Set(xs));

export class Lexicon {
  phrases = new Map<string, [string, Json][]>();
  surnames = new Map<string, string[]>();
  titleTokens = new Map<string, string[]>();
  titleVocab = new Map<string, Set<string>>();
  tidIdf = new Map<string, number>();
  vocab = new Set<string>();
  private tri = new Map<string, Set<string>>();
  clubs = new Map<string, string>();
  known: Set<string>;

  constructor(readonly corpus: Corpus, extraKnown?: Set<string>) {
    this.build(corpus);
    this.known = new Set<string>(this.vocab);
    for (const w of this.vocab) this.known.add(stem(w));
    for (const w of STOPWORDS) {
      this.known.add(stem(w));
      this.known.add(w);
    }
    for (const w of FILLER) this.known.add(w);
    for (const w of extraKnown ?? []) this.known.add(w);
  }

  private add(key: string[], kind: string, value: Json): void {
    if (!key.length) return;
    const k = keyOf(key);
    const list = this.phrases.get(k) ?? [];
    if (!this.phrases.has(k)) this.phrases.set(k, list);
    const sig = JSON.stringify(value);
    if (!list.some(([kk, vv]) => kk === kind && JSON.stringify(vv) === sig)) list.push([kind, value]);
  }

  private build(c: Corpus): void {
    const df = new Map<string, number>();
    for (const t of c.titles.values()) {
      this.add(normKey(t.title), 'title', t.id);
      const short = t.title.split(/\s*[:–—-]\s+|\s*\(/)[0];
      const sk = normKey(short);
      if (sk.length >= 2 && short !== t.title) this.add(sk, 'title', t.id);
      const ws = uniq(toks(t.title).filter((w) => !STOPWORDS.has(w) && !FILLER.has(w) && w.length > 1));
      this.titleTokens.set(t.id, ws);
      for (const w of ws) {
        df.set(w, (df.get(w) ?? 0) + 1);
        if (!this.titleVocab.has(w)) this.titleVocab.set(w, new Set());
        this.titleVocab.get(w)!.add(t.id);
      }
      for (const a of t.authors.split(';')) {
        const parts = toks(a);
        if (parts.length && parts[0].length >= 4) {
          if (!this.surnames.has(parts[0])) this.surnames.set(parts[0], []);
          this.surnames.get(parts[0])!.push(t.id);
        }
      }
    }
    const n = Math.max(1, c.titles.size);
    for (const [w, d] of df) this.tidIdf.set(w, Math.log(1 + n / d));
    for (const [slug, tp] of c.topics) {
      const name = typeof tp.name === 'string' ? tp.name : slug;
      const labels = new Set<string>([name, slug.replace(/-/g, ' '), ...(Array.isArray(tp.aliases) ? tp.aliases : []).filter((a: Json) => typeof a === 'string')]);
      for (const label of labels) {
        this.add(normKey(label), 'topic', slug);
        for (const w of toks(label)) if (w.length > 2) this.vocab.add(w);
      }
    }
    for (const r of c.roadmaps) {
      const slug = r.slug || r.id;
      const key = normKey(r.title);
      this.add(key, 'roadmap', slug);
      if (key.length && key[key.length - 1] === 'roadmap') this.add(key.slice(0, -1), 'roadmap', slug);
      for (const s of r.stages || []) {
        if (s && typeof s === 'object' && typeof s.title === 'string') this.add(normKey(s.title), 'stage', [slug, s.id === undefined ? null : s.id]);
      }
    }
    for (const d of c.docs) if (d.kind === 'post' && d.meta.club) this.clubs.set(d.meta.club, d.meta.club);
    for (const name of this.clubs.keys()) this.add(normKey(name), 'club', name);
    for (const t of c.titles.values()) for (const w of toks(t.title)) if (w.length > 2) this.vocab.add(w);
    for (const w of this.surnames.keys()) this.vocab.add(w);
    for (const w of this.vocab) {
      if (w.length >= 5) {
        for (const g of trigrams(w)) {
          if (!this.tri.has(g)) this.tri.set(g, new Set());
          this.tri.get(g)!.add(w);
        }
      }
    }
  }

  /** Typo repair: a long unknown word becomes the closest vocabulary word within 1-2 edits. */
  correct(tokens: string[]): string[] {
    return tokens.map((t) => {
      if (t.length < 5 || this.known.has(t) || this.known.has(stem(t)) || /^\d+$/.test(t)) return t;
      const tg = trigrams(t);
      const cand = new Map<string, number>();
      for (const g of tg) for (const w of this.tri.get(g) ?? []) cand.set(w, (cand.get(w) ?? 0) + 1);
      let best: string | null = null;
      let bd = 9;
      let bj = 0;
      const lim = t.length < 8 ? 1 : 2;
      for (const [w, inter] of cand) {
        if (Math.abs(w.length - t.length) > lim) continue;
        const d = lev(t, w, lim);
        const j = inter / (tg.size + trigrams(w).size - inter);
        if (d > lim) continue;
        const nj = -j;
        if (best === null || d < bd || (d === bd && nj < bj) || (d === bd && nj === bj && w < best)) {
          best = w;
          bd = d;
          bj = nj;
        }
      }
      return best ?? t;
    });
  }

  extract(qIn: string): Slots {
    const q = fold(qIn);
    const s = emptySlots();
    const wm = WEEK.exec(q);
    if (wm) s.week = `${wm[1]}-W${wm[2]}`;
    const cm = CHAPTER.exec(q);
    if (cm) s.chapterN = parseInt(cm[1] ?? cm[2], 10);
    const tokens = this.correct(toks(q));
    s.corrected = tokens.join(' ');
    const spans: Span[] = [];
    const taken: boolean[] = tokens.map(() => false);
    const free = (a: number, b: number): boolean => !taken.slice(a, b).some(Boolean);
    const mark = (sp: Span): void => {
      spans.push(sp);
      for (let i = sp.start; i < sp.end; i++) taken[i] = true;
    };
    tokens.forEach((t, i) => {
      if (/^t\d{4}$/.test(t) && this.corpus.titles.has(t.toUpperCase())) {
        mark({ start: i, end: i + 1, kind: 'tid', value: t.toUpperCase(), titles: [t.toUpperCase()], ents: [] });
      } else if (/^\d{3}\.\d+$/.test(t) || (/^\d{3}$/.test(t) && i > 0 && CALL_CUES.has(tokens[i - 1]))) {
        mark({ start: i, end: i + 1, kind: 'callno', value: t, titles: [], ents: [] });
      }
    });
    let i = 0;
    while (i < tokens.length) {
      let hit: [number, [string, Json][]] | null = null;
      for (let n = Math.min(MAX_SPAN, tokens.length - i); n > 0; n--) {
        const key = tokens.slice(i, i + n);
        const key2 = key.filter((x) => x !== 'books' && x !== 'book');
        const ents = this.phrases.get(keyOf(key)) ?? this.phrases.get(keyOf(key2));
        if (ents && free(i, i + n) && (n > 1 || key[0].length >= 3 || ents.some(([k]) => k === 'topic'))) {
          hit = [n, ents];
          break;
        }
      }
      if (hit) {
        let [n] = hit;
        const ents = hit[1];
        while (n > 1 && (tokens[i + n - 1] === 'book' || tokens[i + n - 1] === 'books')) n--;
        const kinds = new Set(ents.map(([k]) => k));
        const titles = ents.filter(([k]) => k === 'title').map(([, v]) => v as string);
        if (kinds.has('topic') || kinds.has('roadmap')) {
          const primary = kinds.has('roadmap') && (tokens.includes('roadmap') || tokens.includes('roadmaps') || !kinds.has('topic')) ? 'roadmap' : 'topic';
          const v = ents.find(([k]) => k === primary)![1];
          mark({ start: i, end: i + n, kind: primary, value: v, titles, ents });
        } else if (kinds.has('title')) {
          mark({ start: i, end: i + n, kind: 'title', value: titles[0], titles, ents });
        } else {
          const [k, v] = ents[0];
          mark({ start: i, end: i + n, kind: k, value: v, titles: [], ents });
        }
        i += n;
      } else {
        i += 1;
      }
    }
    // author surname -> candidate titles
    tokens.forEach((t, k) => {
      if (!taken[k] && this.surnames.has(t) && !this.titleVocab.has(t)) {
        mark({ start: k, end: k + 1, kind: 'title', value: null, titles: uniq(this.surnames.get(t)!).slice(0, 6), ents: [] });
      }
    });
    // partial title match: at least 2 distinctive tokens, idf-weighted coverage >= 0.6
    const cand = new Map<string, number[]>();
    tokens.forEach((t, k) => {
      if (taken[k] || STOPWORDS.has(t) || FILLER.has(t)) return;
      for (const tid of this.titleVocab.get(t) ?? []) {
        if (!cand.has(tid)) cand.set(tid, []);
        cand.get(tid)!.push(k);
      }
    });
    const scored: [number, string, number[]][] = [];
    for (const [tid, idxs] of cand) {
      const matched = new Set(idxs.map((k) => tokens[k]));
      if (matched.size < 2) continue;
      const idf = (w: string): number => this.tidIdf.get(w) ?? 1;
      let num = 0;
      for (const w of matched) num += idf(w);
      let den = 0;
      for (const w of this.titleTokens.get(tid)!) den += idf(w);
      const cov = num / Math.max(1e-9, den);
      if (cov >= 0.6) scored.push([cov, tid, idxs]);
    }
    if (scored.length) {
      scored.sort((a, b) => (b[0] !== a[0] ? b[0] - a[0] : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
      const top = scored[0][0];
      const best = scored.filter((x) => x[0] >= top - 0.05).slice(0, 5);
      const lo = Math.min(...best[0][2]);
      const hi = Math.max(...best[0][2]);
      if (free(lo, hi + 1)) mark({ start: lo, end: hi + 1, kind: 'title', value: best[0][1], titles: best.map((x) => x[1]), ents: [] });
    }
    spans.sort((a, b) => a.start - b.start);
    s.spans = spans;
    let cands: string[][] = [];
    for (const sp of spans) {
      if (sp.kind === 'tid') {
        cands.push([sp.value]);
        s.titleExact = true;
      } else if (sp.kind === 'title') {
        cands.push(sp.titles.length ? [...sp.titles] : sp.value ? [sp.value] : []);
      } else if (sp.titles.length) {
        cands.push([...sp.titles]);
      }
      const ents: [string, Json][] = sp.ents.length ? sp.ents : [[sp.kind, sp.value]];
      for (const [k, v] of ents) {
        if (k === 'topic') {
          if (!s.topic) {
            s.topic = v;
            s.topicWords = tokens.slice(sp.start, sp.end).filter((w) => !STOPWORDS.has(w) && w !== 'book' && w !== 'books').map(stem);
          }
        } else if (k === 'roadmap') s.roadmap = s.roadmap || v;
        else if (k === 'stage') {
          s.roadmap = s.roadmap || v[0];
          s.stage = s.stage || v[1];
        } else if (k === 'club') s.club = s.club || v;
        else if (k === 'callno') s.callno = s.callno || v;
      }
      if (sp.kind === 'callno') s.callno = s.callno || sp.value;
    }
    cands = cands.filter((c) => c.length);
    if (cands.length) {
      let inter = new Set(cands[0]);
      for (const c of cands.slice(1)) inter = new Set([...inter].filter((x) => c.includes(x)));
      const ids = inter.size ? cands[0].filter((t) => inter.has(t)) : cands.flat();
      s.titleIds = uniq(ids);
      const pureTitle = spans.some((sp) => sp.kind === 'title' || sp.kind === 'tid');
      if (cands.length > 1 && inter.size === 1) s.topic = !pureTitle ? null : s.topic;
      s.titleExact = s.titleExact || (s.titleIds.length === 1 && (pureTitle || cands.length > 1));
    }
    const out: string[] = [];
    const byStart = new Map(spans.map((sp) => [sp.start, sp]));
    for (let k = 0; k < tokens.length; ) {
      const sp = byStart.get(k);
      if (sp) {
        out.push(MASK[sp.kind]);
        k = sp.end;
      } else {
        out.push(tokens[k]);
        k += 1;
      }
    }
    const masked = s.chapterN !== null ? out.map((w) => (/^\d{1,2}$/.test(w) && parseInt(w, 10) === s.chapterN ? MASK.chapter_n : w)) : out;
    s.masked = masked.join(' ');
    const covered = new Set<number>();
    for (const sp of spans) for (let k = sp.start; k < sp.end; k++) covered.add(k);
    const keep = tokens.filter((t, k) => !covered.has(k) && !STOPWORDS.has(t) && !FILLER.has(t) && !/^\d+$/.test(t) && t.length > 1);
    s.terms = keep.map(stem);
    s.words = keep;
    return s;
  }
}
