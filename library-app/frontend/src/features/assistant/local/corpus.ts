// Port of backend/app/assistant/corpus.py: documents and per-title coverage built from the published packs.
import { chunkWords, pyStr, sanitize, words } from './text';

export type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export const COVERAGE = ['catalog_only', 'summary', 'contents_list', 'chapter_notes'] as const;
export type Coverage = (typeof COVERAGE)[number];
export const COVERAGE_LABEL: Record<Coverage, string> = {
  catalog_only: 'Catalog entry only',
  summary: 'Library summary',
  contents_list: 'Contents list',
  chapter_notes: 'Chapter notes',
};
export const SUMMARY_WORDS = 120;
export const WINDOW = 8;
export const STRIDE = 6;
export const NOTE_WORDS = 150;
export const POST_WORDS = 200;

export const coverageRank = (level: string): number => Math.max(0, COVERAGE.indexOf(level as Coverage));

export interface Doc {
  id: string;
  kind: string;
  title: string;
  text: string;
  topics: string[];
  titleId: string | null;
  authors: string;
  untrusted: boolean;
  meta: Record<string, Json>;
}

export interface TitleRow {
  id: string;
  title: string;
  authors: string;
  year: number | null;
  depts: string[];
  callNo: string | null;
  copies: number;
  issuable: number;
  section: string | null;
  topics: string[];
}

export interface Corpus {
  docs: Doc[];
  titles: Map<string, TitleRow>;
  coverage: Map<string, Coverage>;
  content: Map<string, Json>;
  chapters: Map<string, string[]>;
  notes: Map<string, { n: Json; title: string; summary: string }[]>;
  topics: Map<string, Json>;
  roadmaps: Json[];
  posts: Json[];
  weekly: Json[];
  reels: Json[];
}

const doc = (
  id: string,
  kind: string,
  title: string,
  text: string,
  topics: string[] = [],
  titleId: string | null = null,
  authors = '',
  untrusted = false,
  meta: Record<string, Json> = {},
): Doc => ({ id, kind, title, text, topics, titleId, authors, untrusted, meta });

const rows = (pack: Json): Json[] => (pack && Array.isArray(pack.rows) ? pack.rows : []);
const isObj = (r: Json): boolean => r !== null && typeof r === 'object' && !Array.isArray(r);
const dicts = (pack: Json): Json[] => rows(pack).filter(isObj);
const strs = (v: Json): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

export function decodeCatalog(pack: Json): Map<string, TitleRow> {
  const out = new Map<string, TitleRow>();
  if (!isObj(pack)) return out;
  const cols: string[] = pack.cols || [];
  const depts: string[] = pack.depts || [];
  const sections: string[] = pack.sections || [];
  const topics: string[] = pack.topics || [];
  const ix: Record<string, number> = {};
  cols.forEach((c, i) => (ix[c] = i));
  if (ix.id === undefined || ix.title === undefined) return out;
  const at = (row: Json[], key: string, dflt: Json = null): Json => {
    const i = ix[key];
    return i !== undefined && i < row.length ? row[i] : dflt;
  };
  const pick = (names: string[], idx: Json): string[] =>
    (Array.isArray(idx) ? idx : []).filter((i) => Number.isInteger(i) && i >= 0 && i < names.length).map((i) => names[i]);
  for (const row of rows(pack)) {
    if (!Array.isArray(row) || row.length < cols.length) continue;
    const tid = at(row, 'id');
    const title = at(row, 'title');
    if (typeof tid !== 'string' || typeof title !== 'string') continue;
    const sec = at(row, 'sec', -1);
    out.set(tid, {
      id: tid,
      title,
      authors: at(row, 'authors') || '',
      year: at(row, 'year'),
      depts: pick(depts, at(row, 'depts', [])),
      callNo: at(row, 'callNo'),
      copies: Math.trunc(Number(at(row, 'copies', 0) || 0)),
      issuable: Math.trunc(Number(at(row, 'issuable', 0) || 0)),
      section: Number.isInteger(sec) && sec >= 0 && sec < sections.length ? sections[sec] : null,
      topics: pick(topics, at(row, 'topics', [])),
    });
  }
  return out;
}

function titleDocs(c: Corpus): void {
  for (const t of c.titles.values()) {
    const text = [t.title, t.authors, t.depts.join(' '), t.callNo || '', t.topics.map((s) => s.replace(/-/g, ' ')).join(' ')]
      .filter(Boolean)
      .join(' ');
    c.docs.push(doc(`title:${t.id}`, 'title', t.title, text, [...t.topics], t.id, t.authors));
  }
}

function contentDocs(c: Corpus, packs: Record<string, Json>): void {
  for (const r of dicts(packs.content)) {
    const tid = r.titleId;
    if (!c.titles.has(tid) || typeof r.summary !== 'string') continue;
    c.content.set(tid, r);
    const t = c.titles.get(tid)!;
    const prefix = t.authors ? `${t.title} by ${t.authors}:` : `${t.title}:`;
    const extra = [...strs(r.keyTopics), ...strs(r.subjectsServed)].join(' ');
    const body = [sanitize(r.summary, 4000), sanitize(r.bestFor, 600), extra].filter(Boolean).join(' ');
    chunkWords(body, SUMMARY_WORDS).forEach((chunk, i) =>
      c.docs.push(
        doc(`summary:${tid}#${i}`, 'summary', t.title, `${prefix} ${chunk}`, [...t.topics], tid, t.authors, false, {
          verification: r.verification === undefined ? null : r.verification,
        }),
      ),
    );
  }
}

function chapterDocs(c: Corpus, packs: Record<string, Json>): void {
  for (const r of dicts(packs.chapters)) {
    const tid = r.titleId;
    if (!c.titles.has(tid)) continue;
    const t = c.titles.get(tid)!;
    const chapters = strs(r.chapters).map((x) => sanitize(x, 200));
    const notes: { n: Json; title: string; summary: string }[] = [];
    for (const n of Array.isArray(r.chapterNotes) ? r.chapterNotes : []) {
      if (isObj(n) && typeof n.title === 'string' && typeof n.summary === 'string') {
        notes.push({ n: n.n === undefined ? null : n.n, title: sanitize(n.title, 200), summary: words(sanitize(n.summary, 1100)).slice(0, NOTE_WORDS).join(' ') });
      }
    }
    if (chapters.length) {
      c.chapters.set(tid, chapters);
      c.docs.push(doc(`contents:${tid}`, 'contents', t.title, `${t.title} contents: ${chapters.join('; ')}`, [...t.topics], tid, t.authors));
      let start = 0;
      while (start < chapters.length) {
        const win = chapters.slice(start, start + WINDOW);
        const a = start + 1;
        const b = start + win.length;
        c.docs.push(
          doc(`contents:${tid}#${a}-${b}`, 'contents', t.title, `${t.title} chapters ${a}-${b}: ${win.join('; ')}`, [...t.topics], tid, t.authors, false, { from: a, to: b }),
        );
        if (start + WINDOW >= chapters.length) break;
        start += STRIDE;
      }
    }
    if (notes.length) {
      c.notes.set(tid, notes);
      for (const n of notes) {
        c.docs.push(
          doc(`chapterNote:${tid}#${pyStr(n.n)}`, 'chapterNote', t.title, `${t.title}, chapter ${pyStr(n.n)} ${n.title}: ${n.summary}`, [...t.topics], tid, t.authors, false, { n: n.n, chapter: n.title }),
        );
      }
    }
  }
}

function coverage(c: Corpus): void {
  for (const tid of c.titles.keys()) {
    c.coverage.set(tid, c.notes.has(tid) ? 'chapter_notes' : c.chapters.has(tid) ? 'contents_list' : c.content.has(tid) ? 'summary' : 'catalog_only');
  }
}

function topicDocs(c: Corpus, packs: Record<string, Json>): void {
  for (const r of dicts(packs.topics)) {
    const slug = r.slug;
    if (typeof slug !== 'string') continue;
    c.topics.set(slug, r);
    const name = typeof r.name === 'string' ? r.name : slug;
    c.docs.push(doc(`topic:${slug}`, 'topic', name, [name, ...strs(r.aliases)].join(' '), [slug]));
  }
}

function roadmapDocs(c: Corpus, packs: Record<string, Json>): void {
  for (const r of dicts(packs.roadmaps)) {
    const slug = r.slug || r.id;
    if (typeof slug !== 'string' || typeof r.title !== 'string') continue;
    c.roadmaps.push(r);
    const stages = (Array.isArray(r.stages) ? r.stages : []).filter((s: Json) => isObj(s) && typeof s.title === 'string');
    c.docs.push(
      doc(`roadmap:${slug}`, 'roadmap', r.title, [r.title, sanitize(r.domain, 60), sanitize(r.summary, 600), stages.map((s: Json) => s.title).join(' ')].join(' '), []),
    );
    for (const s of stages) {
      const topics = strs(s.topics);
      const text = [s.title, sanitize(s.description, 500), strs(s.outcomes).join(' '), topics.map((t) => t.replace(/-/g, ' ')).join(' ')].join(' ');
      c.docs.push(doc(`stage:${slug}/${pyStr(s.id, 'None')}`, 'stage', `${r.title}: ${s.title}`, text, topics, null, '', false, { roadmap: slug, stage: s.id }));
    }
  }
}

function postDocs(c: Corpus, packs: Record<string, Json>): void {
  const clubs = new Map<string, Json>();
  for (const r of dicts(packs.hub)) if (r.kind === 'club') clubs.set(r.id, r);
  for (const r of dicts(packs.hub)) {
    if (!['article', 'podcast', 'event'].includes(r.kind) || typeof r.id !== 'string') continue;
    c.posts.push(r);
    const title = sanitize(r.title, 140);
    const club = clubs.get(r.clubId) ?? {};
    const topics = strs(r.topics);
    const body = r.kind === 'article' ? r.body : r.showNotes;
    const parts: string[] = [sanitize(r.excerpt, 280)];
    if (typeof body === 'string' && body.trim()) {
      for (const section of body.split('\n#')) parts.push(...chunkWords(sanitize(section.replace(/^#+/, ''), 20000), POST_WORDS));
    }
    if (r.kind === 'event') parts.push(sanitize(`${pyStr(r.eventAt)} ${pyStr(r.venue)}`, 200));
    parts
      .filter(Boolean)
      .forEach((chunk, i) =>
        c.docs.push(doc(`post:${r.id}#${i}`, 'post', title, `${title}: ${chunk}`, topics, null, '', true, { post: r.id, postKind: r.kind, club: sanitize(club.name, 80) })),
      );
  }
}

function weeklyDocs(c: Corpus, packs: Record<string, Json>): void {
  for (const name of Object.keys(packs).filter((k) => k.startsWith('weekly-')).sort()) {
    for (const issue of dicts(packs[name])) {
      const week = typeof issue.week === 'string' ? issue.week : name.slice(7);
      const items = (Array.isArray(issue.items) ? issue.items : []).filter((it: Json) => isObj(it) && typeof it.title === 'string');
      c.weekly.push({ ...issue, week, items });
      items.forEach((it: Json, i: number) =>
        c.docs.push(doc(`weekly:${week}#${i}`, 'weekly', sanitize(it.title, 140), sanitize(`${it.title}. ${pyStr(it.note)}`, 400), strs(it.topics), null, '', true, { week, i })),
      );
    }
  }
}

function reelDocs(c: Corpus, packs: Record<string, Json>): void {
  for (const r of dicts(packs.reels)) {
    if (typeof r.id !== 'string' || typeof r.headline !== 'string') continue;
    c.reels.push(r);
    c.docs.push(doc(`reel:${r.id}`, 'reel', sanitize(r.headline, 90), sanitize(`${r.headline}. ${pyStr(r.body)}`, 400), strs(r.topics), c.titles.has(r.titleId) ? r.titleId : null, '', true));
  }
}

export function buildCorpus(packs: Record<string, Json>): Corpus {
  const c: Corpus = {
    docs: [], titles: decodeCatalog(packs.catalog), coverage: new Map(), content: new Map(), chapters: new Map(), notes: new Map(),
    topics: new Map(), roadmaps: [], posts: [], weekly: [], reels: [],
  };
  titleDocs(c);
  contentDocs(c, packs);
  chapterDocs(c, packs);
  coverage(c);
  topicDocs(c, packs);
  roadmapDocs(c, packs);
  postDocs(c, packs);
  weeklyDocs(c, packs);
  reelDocs(c, packs);
  return c;
}
