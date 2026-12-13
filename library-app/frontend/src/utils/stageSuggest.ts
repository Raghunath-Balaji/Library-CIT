// Port of backend/app/roadmaps/suggest.py (Corpus, resolve_topics, BM25, suggest_stage) for the free edition, where the device
// computes a student's custom-stage suggestions itself. Parity fixture: seed/fixtures/parity/stages.json (made by the Python code).
// The device corpus is built from the catalog titles and the topics pack only (no summaries or chapters), a documented difference.

const W_TOPIC = 0.5;
const W_TEXT = 0.4;
const W_RECENT = 0.1;
const MIN_TEXT = 0.12;
const TEXT_SAT = 0.45;
const STRONG_TEXT = 0.6;
const MIN_SCORE = 0.3;
const STRONG_SCORE = 0.5;
const MAX_SUGGESTED = 8;
const RECENT_YEARS = 8;
const OLD_YEARS = 20;
const K1 = 1.2;
const B = 0.75;
const TECH_ROOTS = new Set(['programming', 'computer-systems', 'artificial-intelligence-ml', 'networks-and-security', 'software-engineering-area', 'web-technologies', 'databases-data', 'data-structures-algorithms']);
const STOP = new Set(
  ('a an and are as at be by for from in into is it of on or that the this to with your you using use how what who learn learning basics introduction intro get gets can will its their than then so such about build building run running work working').split(' ')
);

function fold(tok: string): string {
  if (tok.length > 4 && tok.endsWith('ies')) return tok.slice(0, -3) + 'y';
  if (tok.length > 3 && tok.endsWith('s') && !(tok.endsWith('ss') || tok.endsWith('us') || tok.endsWith('is'))) return tok.slice(0, -1);
  return tok;
}

/** Lowercase, punctuation to spaces, collapsed, light plural fold per word (topics/vocab.py normalise_phrase). */
export function normalisePhrase(s: string): string {
  const t = (s || '').toLowerCase().split('&').join(' and ').split('c++').join('cpp').split('c#').join('csharp');
  return t.replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean).map(fold).join(' ');
}

export function tokens(text: string): string[] {
  return normalisePhrase(text).split(' ').filter((t) => t && !STOP.has(t) && t.length > 1);
}

export interface TopicRow { slug?: string; name?: string; aliases?: string[]; parent?: string; freeResources?: { label: string; url: string; kind?: string }[] }
export interface CorpusTitle { id: string; title: string; year?: number | null; copies: number; topics: string[] }

interface Doc { id: string; year: number | null; copies: number; topics: Set<string>; tf: Map<string, number>; length: number }

export class Corpus {
  docs = new Map<string, Doc>();
  topicRows = new Map<string, TopicRow>();
  private df = new Map<string, number>();
  private postings = new Map<string, Doc[]>();
  private n: number;
  private avgLen: number;
  private alias = new Map<string, string[]>();

  constructor(titles: CorpusTitle[], topicRows: TopicRow[]) {
    let total = 0;
    for (const t of titles) {
      const tf = new Map<string, number>();
      let length = 0;
      for (let k = 0; k < 3; k++) {
        // the title counts three times, like the server's corpus
        for (const tok of tokens(t.title)) {
          tf.set(tok, (tf.get(tok) ?? 0) + 1);
          length += 1;
        }
      }
      this.docs.set(t.id, { id: t.id, year: t.year ?? null, copies: t.copies, topics: new Set(t.topics), tf, length });
    }
    for (const r of topicRows) if (r.slug) this.topicRows.set(r.slug, r);
    this.docs.forEach((d) => {
      total += d.length;
      d.tf.forEach((_, term) => {
        this.df.set(term, (this.df.get(term) ?? 0) + 1);
        const list = this.postings.get(term) ?? [];
        list.push(d);
        this.postings.set(term, list);
      });
    });
    this.n = this.docs.size;
    this.avgLen = this.n ? total / this.n : 1;
    for (const slug of Array.from(this.topicRows.keys()).sort()) {
      const r = this.topicRows.get(slug)!;
      const phrases = new Set([normalisePhrase(r.name ?? ''), normalisePhrase(slug.split('-').join(' ')), ...(r.aliases ?? []).map(normalisePhrase)]);
      phrases.forEach((p) => {
        if (!p) return;
        const list = this.alias.get(p) ?? [];
        if (!list.includes(slug)) list.push(slug);
        this.alias.set(p, list);
      });
    }
  }

  isTech(slugs: Iterable<string>): boolean {
    for (let s of Array.from(slugs)) {
      let seen = 0;
      while (s && seen < 5) {
        if (TECH_ROOTS.has(s)) return true;
        s = this.topicRows.get(s)?.parent ?? '';
        seen += 1;
      }
    }
    return false;
  }

  resolveTopics(text: string, limit = 3): string[] {
    const toks = normalisePhrase(text).split(' ').filter(Boolean);
    const hits = new Map<string, number>();
    for (let i = 0; i < toks.length; i++) {
      for (let n = Math.min(8, toks.length - i); n > 0; n--) {
        for (const slug of this.alias.get(toks.slice(i, i + n).join(' ')) ?? []) hits.set(slug, Math.max(hits.get(slug) ?? 0, n));
      }
    }
    return Array.from(hits.entries())
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .slice(0, limit)
      .map(([s]) => s);
  }

  private idf(term: string): number {
    const n = this.df.get(term) ?? 0;
    return Math.log(1 + (this.n - n + 0.5) / (n + 0.5));
  }

  bm25(query: Map<string, number>): Map<string, number> {
    let ceiling = 0;
    query.forEach((w, t) => (ceiling += w * this.idf(t) * (K1 + 1) * (w >= 2 ? 1.0 : 0.6)));
    if (!ceiling) ceiling = 1.0;
    const out = new Map<string, number>();
    query.forEach((w, term) => {
      const idf = this.idf(term);
      for (const d of this.postings.get(term) ?? []) {
        const f = d.tf.get(term)!;
        const s = (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.length) / this.avgLen));
        out.set(d.id, (out.get(d.id) ?? 0) + w * s);
      }
    });
    const norm = new Map<string, number>();
    out.forEach((v, k) => norm.set(k, Math.min(1.0, v / ceiling)));
    return norm;
  }
}

export interface Candidate { id: string; score: number; text: number; topic: number; year: number | null; copies: number; pinned: boolean }
export interface StageResult { suggested: string[]; coverage: 'good' | 'thin' | 'dated' | 'none'; candidates: Candidate[] }

// Python round(x, 4) on a double: round half to even on the exact decimal value; toFixed rounds the exact binary value half up,
// which differs only on exact binary halves (not reachable with these scores).
const round4 = (x: number) => Number(x.toFixed(4));

export function stageQuery(stage: { title?: string; description?: string; outcomes?: string[] }): Map<string, number> {
  const q = new Map<string, number>();
  for (const tok of tokens(stage.title ?? '')) q.set(tok, Math.max(q.get(tok) ?? 0, 3.0));
  const rest = [stage.description ?? '', ...(stage.outcomes ?? [])].filter((x) => typeof x === 'string');
  for (const tok of tokens(rest.join(' '))) q.set(tok, Math.max(q.get(tok) ?? 0, 1.0));
  return q;
}

export function recency(year: number | null, nowYear: number): number {
  if (!year) return 0.5;
  const age = nowYear - year;
  if (age <= RECENT_YEARS) return 1.0;
  return Math.max(0.0, 1.0 - (age - RECENT_YEARS) / (OLD_YEARS - RECENT_YEARS));
}

export function coverageOf(cands: Candidate[], tech: boolean, nowYear: number): StageResult['coverage'] {
  if (!cands.length) return 'none';
  const recent = cands.filter((c) => !c.year || nowYear - c.year <= RECENT_YEARS);
  const old = cands.filter((c) => c.year && nowYear - c.year > RECENT_YEARS);
  if (tech && recent.length < 2 && (!recent.length || old.length >= 2)) return 'dated';
  if (cands.length === 1 || cands.reduce((a, c) => a + c.copies, 0) <= 2) return 'thin';
  return cands.filter((c) => c.score >= STRONG_SCORE || c.pinned).length >= 2 ? 'good' : 'thin';
}

export function suggestStage(
  stage: { title?: string; description?: string; outcomes?: string[]; pinnedTitleIds?: string[] },
  corpus: Corpus,
  nowYear: number,
  topics: string[]
): StageResult {
  const stageTopics = new Set(topics);
  const pinned = new Set((stage.pinnedTitleIds ?? []).filter((t) => corpus.docs.has(t)));
  const text = corpus.bm25(stageQuery(stage));
  const cands: Candidate[] = [];
  const pool = new Set<string>([...Array.from(text.keys()), ...Array.from(pinned)]);
  pool.forEach((tid) => {
    const d = corpus.docs.get(tid)!;
    let shared = 0;
    d.topics.forEach((t) => stageTopics.has(t) && (shared += 1));
    const topic = stageTopics.size ? shared / stageTopics.size : 0.0;
    const tx = text.get(tid) ?? 0.0;
    const isPinned = pinned.has(tid);
    if (!isPinned && (tx < MIN_TEXT || (topic === 0 && tx < STRONG_TEXT))) return;
    const score = W_TOPIC * topic + W_TEXT * Math.min(1.0, tx / TEXT_SAT) + W_RECENT * recency(d.year, nowYear);
    if (isPinned || score >= MIN_SCORE) cands.push({ id: tid, score: round4(score), text: round4(tx), topic: round4(topic), year: d.year, copies: d.copies, pinned: isPinned });
  });
  const ranked = cands.sort(
    (a, b) => Number(!a.pinned) - Number(!b.pinned) || b.score - a.score || b.copies - a.copies || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
  return { suggested: ranked.slice(0, MAX_SUGGESTED).map((c) => c.id), coverage: coverageOf(ranked, corpus.isTech(stageTopics), nowYear), candidates: ranked };
}

/** Titles of a decoded catalog index in the shape the corpus needs. */
export function corpusFromCatalog(titles: { id: string; title: string; year?: number; copies: number; topics: string[] }[], topicRows: TopicRow[]): Corpus {
  return new Corpus(titles.map((t) => ({ id: t.id, title: t.title, year: t.year ?? null, copies: t.copies, topics: t.topics })), topicRows);
}
