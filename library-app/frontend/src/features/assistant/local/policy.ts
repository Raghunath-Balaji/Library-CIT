// Port of backend/app/assistant/policy.py: decide what to do with an Understanding, then compose an extractive answer from
// retrieved rows. Every value in an answer is copied from a pack row or is the cleaned query text (quoted, at most 60 chars).
import { COVERAGE_LABEL, coverageRank, type Doc, type Json } from './corpus';
import type { AssistantIndex } from './index';
import type { Slots } from './lexicon';
import { bestSentences, overlap, render } from './templates';
import { sanitize, tokenize } from './text';

export const BOOK_KINDS = new Set(['title', 'summary', 'contents', 'chapterNote']);
export const QUOTE_KINDS = new Set(['chapterNote', 'summary', 'contents']);
export const REQUEST_WORDS = new Set(
  ('request buy purchase order procure add collection library suggest kindly semester next new book books please want ' +
    'like would can could you we the to for a an of i me my us get need should have got that this it is not here').split(' '),
);
export const STAGE_WORDS = new Set(
  'add stage custom new create put include step append insert extend make roadmap path learning my own one more extra called named customise'.split(' '),
);
const ARITH = /\d\s*(?:[-+*/x]|times|plus|minus|divided by|multiplied by)\s*\d/i;
const PRONOUNS = new Set('it this that its they them these'.split(' '));
export const EXAMPLES = ['Books on operating systems', 'Where is Engineering Thermodynamics', 'What is in the DevOps roadmap', 'Any events this week'];

export interface Thresholds {
  pTop: number;
  margin: number;
  pOos: number;
}
export const DEFAULT_THRESHOLDS: Thresholds = { pTop: 0.6, margin: 0.2, pOos: 0.7 };

export interface Context {
  titleId: string | null;
  topic: string | null;
  roadmapId: string | null;
  intent: string | null;
}
export const emptyContext = (): Context => ({ titleId: null, topic: null, roadmapId: null, intent: null });

export interface Understanding {
  intent: string;
  p: number;
  margin: number;
  slots: Slots;
  ranked: [string, number][];
  query: string;
}

type Ix = AssistantIndex;
const afterColon = (t: string): string => (t.includes(': ') ? t.slice(t.indexOf(': ') + 2) : t);
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export class Builder {
  parts: Json[] = [];
  chips: { label: string; action: Json }[] = [];
  seen = new Set<string>();
  cited = new Map<string, Json>();
  fallback = false;
  clarify = false;
  notHeld = false;
  notHeldTerms: string | null = null;
  decline = false;
  constructor(readonly ix: Ix) {}

  see(...ids: (string | null | undefined)[]): void {
    for (const i of ids) if (i) this.seen.add(i);
  }
  seeTitle(tid: string): void {
    this.see(`title:${tid}`);
  }
  cite(docId: string, label: string, titleId: string | null = null): void {
    this.cited.set(docId, { kind: docId.split(':', 1)[0], id: docId, titleId, label });
  }
  text(template: string, cites: string[] = [], slots: Record<string, unknown> = {}): void {
    this.parts.push({ type: 'text', template, text: render(template, slots), cites: [...cites] });
  }
  items(ids: string[], reasons?: Record<string, string | null>): void {
    const c = this.ix.corpus;
    const out: Json[] = [];
    for (const tid of ids) {
      const t = c.titles.get(tid);
      if (!t) continue;
      this.seeTitle(tid);
      this.cite(`title:${tid}`, t.title, tid);
      out.push({ titleId: tid, title: t.title, authors: t.authors, section: t.section, callNo: t.callNo, coverage: c.coverage.get(tid) ?? 'catalog_only', reason: reasons?.[tid] ?? null });
    }
    if (out.length) {
      this.parts.push({ type: 'titles', items: out, cites: out.map((i) => `title:${i.titleId}`) });
      for (const i of out.slice(0, 3)) this.chip('Open title', { type: 'open_title', titleId: i.titleId });
    }
  }
  quote(doc: Doc, text: string, label: string): void {
    this.see(doc.id);
    this.cite(doc.id, label, doc.titleId);
    this.parts.push({ type: 'quote', docId: doc.id, label, text, cites: [doc.id], untrusted: doc.untrusted });
  }
  chip(label: string, action: Json): void {
    const sig = JSON.stringify(action);
    if (!this.chips.some((c) => c.label === label && JSON.stringify(c.action) === sig)) this.chips.push({ label, action });
  }
}

const stemIn = (word: string, stems: string[]): boolean => {
  const t = tokenize(word);
  return t.length > 0 && stems.includes(t[0]);
};

export function cleanTerms(terms: string[] | string, limit = 60): string {
  const s = typeof terms === 'string' ? terms : terms.join(' ');
  return s.replace(/[^\p{L}\p{N}_\s+#.-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, limit);
}

const titleCase = (s: string): string =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w === w.toUpperCase() && w !== w.toLowerCase() ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');

// ---- retrieval helpers ----
const tokCache = new WeakMap<object, Map<string, Set<string>>>();
function docTokens(ix: Ix, tid: string): Set<string> {
  let cache = tokCache.get(ix);
  if (!cache) tokCache.set(ix, (cache = new Map()));
  let toks = cache.get(tid);
  if (!toks) {
    toks = new Set();
    const t = ix.corpus.titles.get(tid);
    if (t) for (const x of tokenize(`${t.title} ${t.authors} ${t.topics.map((s) => s.replace(/-/g, ' ')).join(' ')}`)) toks.add(x);
    for (const d of ix.titleDocs.get(tid) ?? []) for (const x of tokenize(d.text)) toks.add(x);
    cache.set(tid, toks);
  }
  return toks;
}

interface Res {
  tid: string;
  reason: string | null;
  cov: number;
  doc: Doc;
}

export function searchTitles(ix: Ix, query: string, terms: string[], b: Builder, k = 5, kinds: Set<string> = BOOK_KINDS): Res[] {
  const hits = ix.retriever.search(query, 40, kinds);
  const out: Res[] = [];
  const seen = new Set<string>();
  for (const h of hits) {
    const tid = h.doc.titleId;
    if (!tid || seen.has(tid) || !ix.corpus.titles.has(tid)) continue;
    seen.add(tid);
    b.see(h.doc.id);
    b.seeTitle(tid);
    let reason: string | null = null;
    if (h.doc.kind === 'chapterNote') reason = `chapter ${h.doc.meta.n} ${h.doc.meta.chapter}`;
    else if (h.doc.kind === 'contents') reason = 'contents list';
    else if (h.doc.kind === 'summary') reason = 'library summary';
    const uterms = new Set(terms);
    const have = docTokens(ix, tid);
    let hit = 0;
    for (const t of uterms) if (have.has(t)) hit++;
    out.push({ tid, reason, cov: terms.length ? hit / uterms.size : 1.0, doc: h.doc });
    if (out.length >= k) break;
  }
  return out;
}

const reasonsOf = (res: Res[]): Record<string, string | null> => Object.fromEntries(res.map((r) => [r.tid, r.reason]));
const topicTitles = (ix: Ix, slug: string): string[] => [...ix.corpus.titles.values()].filter((t) => t.topics.includes(slug)).map((t) => t.id);

function resolveTitles(u: Understanding, ctx: Context): string[] {
  if (u.slots.titleIds.length) return u.slots.titleIds;
  if (ctx.titleId) {
    const toks = new Set(u.query.toLowerCase().split(/\s+/).filter(Boolean));
    if ([...toks].some((t) => PRONOUNS.has(t)) || u.slots.terms.length <= 1) return [ctx.titleId];
  }
  return [];
}

/** The single resolved title id, or set up a clarify answer and return null. */
function needTitle(b: Builder, u: Understanding, idsIn: string[], exactOk = true): string | null {
  const c = b.ix.corpus;
  const ids = idsIn
    .filter((i) => c.titles.has(i))
    .sort((x, y) => coverageRank(c.coverage.get(y) ?? '') - coverageRank(c.coverage.get(x) ?? '') || c.titles.get(y)!.copies - c.titles.get(x)!.copies || cmp(x, y));
  if (ids.length === 1 && (u.slots.titleExact || exactOk)) return ids[0];
  if (ids.length > 1) {
    b.clarify = true;
    b.text('clarify.title');
    for (const tid of ids.slice(0, 3)) {
      b.seeTitle(tid);
      b.chip(c.titles.get(tid)!.title, { type: 'ask', q: c.titles.get(tid)!.title });
    }
    b.items(ids.slice(0, 3));
    return null;
  }
  return null;
}

function notHeld(b: Builder, terms: string[] | string): void {
  const t = cleanTerms(terms);
  b.notHeld = true;
  b.notHeldTerms = t;
  b.text('not_held', [], { terms: t });
  b.chip('Request this book', { type: 'request_book', title: titleCase(t), confirm: true });
}

function heldState(results: Res[], terms: string[]): 'held' | 'closest' | 'none' {
  if (!terms.length || !results.length) return results.length && !terms.length ? 'held' : 'none';
  const best = Math.max(...results.map((r) => r.cov));
  return best >= 0.99 ? 'held' : best >= 0.7 ? 'closest' : 'none';
}

// ---- handlers ----
type Handler = (ix: Ix, u: Understanding, ctx: Context, b: Builder) => void;

const hFindBooks: Handler = (ix, u, ctx, b) => {
  const s = u.slots;
  const terms = s.terms;
  if (!terms.length && !s.topic) {
    if (!resolveTitles(u, ctx).length) {
      b.text('find.need_terms');
      return;
    }
  }
  const q = s.corrected || u.query;
  const res = searchTitles(ix, q, terms, b);
  if (s.topic) {
    const tagged = topicTitles(ix, s.topic);
    const rank = new Map(res.map((r, n) => [r.tid, n]));
    const ids = tagged
      .sort((a, c) => coverageRank(ix.corpus.coverage.get(c) ?? '') - coverageRank(ix.corpus.coverage.get(a) ?? '') || (rank.get(a) ?? 99) - (rank.get(c) ?? 99) || cmp(a, c))
      .slice(0, 5);
    if (ids.length) {
      const name = ix.corpus.topics.get(s.topic)?.name || s.topic;
      b.text('find.topic', [], { topic: name });
      b.items(ids, reasonsOf(res));
      b.chip('Show on map', { type: 'show_on_map', topic: s.topic });
      return;
    }
  }
  if (s.titleIds.length && s.titleExact) {
    b.text('find.found', [], { terms: cleanTerms(s.corrected) });
    b.items(s.titleIds.slice(0, 5));
    return;
  }
  const state = heldState(res, terms);
  if (state === 'none') {
    notHeld(b, s.words.length ? s.words : s.corrected);
    if (res.length && res[0].cov >= 0.5) b.items(res.slice(0, 3).map((r) => r.tid), reasonsOf(res));
    return;
  }
  b.text(state === 'held' ? 'find.found' : 'find.closest', [], { terms: cleanTerms(s.words.length ? s.words : s.corrected) });
  b.items(res.map((r) => r.tid), reasonsOf(res));
  if (res.length) b.chip('Show on map', { type: 'show_on_map', titleId: res[0].tid });
};

function titleFromSearch(ix: Ix, u: Understanding, b: Builder): string | null {
  const terms = u.slots.terms;
  if (!terms.length) return null;
  const res = searchTitles(ix, u.slots.corrected || u.query, terms, b, 4, new Set(['title']));
  if (!res.length) {
    notHeld(b, u.slots.words);
    return null;
  }
  const top = res[0];
  if (top.cov >= 0.99 && (res.length === 1 || res[1].cov < 0.99)) return top.tid;
  if (top.cov < 0.5) {
    notHeld(b, u.slots.words);
    return null;
  }
  b.clarify = true;
  b.text('clarify.title');
  b.items(res.slice(0, 3).map((r) => r.tid));
  for (const r of res.slice(0, 3)) b.chip(ix.corpus.titles.get(r.tid)!.title, { type: 'ask', q: ix.corpus.titles.get(r.tid)!.title });
  return null;
}

function pickTitle(ix: Ix, u: Understanding, ctx: Context, b: Builder): string | null {
  const ids = resolveTitles(u, ctx);
  return ids.length ? needTitle(b, u, ids) : titleFromSearch(ix, u, b);
}

const hAvailability: Handler = (ix, u, ctx, b) => {
  const tid = pickTitle(ix, u, ctx, b);
  if (!tid) return;
  const t = ix.corpus.titles.get(tid)!;
  b.seeTitle(tid);
  if (t.copies <= 0) b.text('availability.nocopies', [`title:${tid}`], { title: t.title });
  else if (t.issuable > 0) b.text('availability.one', [`title:${tid}`], { title: t.title, issuable: t.issuable, copies: t.copies });
  else b.text('availability.none', [`title:${tid}`], { title: t.title, copies: t.copies });
  b.items([tid]);
  b.chip('Show on map', { type: 'show_on_map', titleId: tid });
};

const hLocate: Handler = (ix, u, ctx, b) => {
  const c = ix.corpus;
  const s = u.slots;
  if (s.callno && !s.titleIds.length) {
    const rows = [...c.titles.values()].filter((t) => (t.callNo || '').startsWith(s.callno!));
    const secs = Array.from(new Set(rows.map((t) => t.section).filter(Boolean) as string[])).sort();
    for (const t of rows.slice(0, 5)) b.seeTitle(t.id);
    if (rows.length && secs.length) {
      b.text('locate.callno', [], { callno: s.callno, section: secs.slice(0, 3).join(', ') });
      b.items(rows.slice(0, 5).map((t) => t.id));
      b.chip('Show on map', { type: 'show_on_map', titleId: rows[0].id });
      return;
    }
    b.text('locate.none');
    return;
  }
  if (s.topic && (!s.titleIds.length || s.titleIds.length > 1 || u.query.toLowerCase().split(/\s+/).includes('books'))) {
    const counts = new Map<string, number>();
    for (const t of topicTitles(ix, s.topic)) {
      const sec = c.titles.get(t)!.section;
      if (sec) {
        counts.set(sec, (counts.get(sec) ?? 0) + 1);
        b.seeTitle(t);
      }
    }
    if (counts.size) {
      const name = c.topics.get(s.topic)?.name || s.topic;
      const top = [...counts.keys()].sort((x, y) => counts.get(y)! - counts.get(x)! || cmp(x, y))[0];
      b.text('locate.topic', [], { topic: name, section: top });
      b.chip('Show on map', { type: 'show_on_map', topic: s.topic, section: top });
      return;
    }
  }
  const tid = pickTitle(ix, u, ctx, b);
  if (!tid) {
    if (!b.parts.length) b.text('locate.none');
    return;
  }
  const t = c.titles.get(tid)!;
  b.seeTitle(tid);
  if (t.section && t.callNo) b.text('locate.one', [`title:${tid}`], { title: t.title, section: t.section, callno: t.callNo });
  else if (t.callNo) b.text('locate.nosection', [`title:${tid}`], { title: t.title, callno: t.callNo });
  else b.text('locate.nocall', [`title:${tid}`], { title: t.title });
  b.items([tid]);
  b.chip('Show on map', { type: 'show_on_map', titleId: tid });
};

const summaryDoc = (ix: Ix, tid: string): Doc | undefined => (ix.titleDocs.get(tid) ?? []).find((d) => d.kind === 'summary' && d.id.endsWith('#0'));

const hAbout: Handler = (ix, u, ctx, b) => {
  const tid = pickTitle(ix, u, ctx, b);
  if (!tid) return;
  const c = ix.corpus;
  const t = c.titles.get(tid)!;
  const cov = COVERAGE_LABEL[c.coverage.get(tid) ?? 'catalog_only'];
  b.seeTitle(tid);
  const doc = summaryDoc(ix, tid);
  if (doc) {
    const row = c.content.get(tid) ?? {};
    b.text('about.summary', [`title:${tid}`], { title: t.title, authors: t.authors || 'unknown author', difficulty: row.difficulty || 'not stated', coverage: cov });
    b.quote(doc, bestSentences(afterColon(doc.text), [], 2), `From the library summary of ${t.title}`);
  } else {
    b.text('about.catalog', [`title:${tid}`], { title: t.title, authors: t.authors || 'an unknown author', coverage: cov });
  }
  b.items([tid]);
  b.chip('Chapters', { type: 'ask', q: `chapters of ${t.title}` });
};

const hChapters: Handler = (ix, u, ctx, b) => {
  const tid = pickTitle(ix, u, ctx, b);
  if (!tid) return;
  const c = ix.corpus;
  const t = c.titles.get(tid)!;
  b.seeTitle(tid);
  const n = u.slots.chapterN;
  const chapters = c.chapters.get(tid) ?? [];
  const note = n ? ix.docById.get(`chapterNote:${tid}#${n}`) : undefined;
  if (n && note) {
    b.quote(note, afterColon(note.text), `From ${t.title}, chapter ${n}`);
  } else if (n && n > 0 && n <= chapters.length) {
    const d = ix.docById.get(`contents:${tid}`);
    if (d) {
      b.see(d.id);
      b.cite(d.id, `Contents of ${t.title}`, tid);
    }
    b.text('chapters.one', d ? [d.id] : [], { n, title: t.title, chapter: chapters[n - 1] });
  } else if (chapters.length) {
    const d = ix.docById.get(`contents:${tid}`);
    if (d) {
      b.see(d.id);
      b.cite(d.id, `Contents of ${t.title}`, tid);
    }
    const shown = chapters.slice(0, 12);
    const more = chapters.length - shown.length;
    if (more > 0) b.text('chapters.more', d ? [d.id] : [], { title: t.title, chapters: shown.join('; '), more });
    else b.text('chapters.list', d ? [d.id] : [], { title: t.title, chapters: shown.join('; ') });
  } else {
    b.text('chapters.none', [`title:${tid}`], { title: t.title, coverage: COVERAGE_LABEL[c.coverage.get(tid) ?? 'catalog_only'] });
  }
  b.items([tid]);
};

const hExplain: Handler = (ix, u, _ctx, b) => {
  const s = u.slots;
  const terms = [...s.terms, ...s.topicWords];
  const topicHits = [...s.words, ...s.corrected.split(/\s+/).filter((w) => w && stemIn(w, s.topicWords))];
  const shown = cleanTerms([...s.words, ...s.topicWords].length && topicHits.length ? topicHits : s.corrected);
  if (terms.length) {
    const hits = ix.retriever.search(s.corrected || u.query, 12, QUOTE_KINDS);
    let best: [(typeof hits)[number], string] | null = null;
    for (const h of hits) {
      if (h.doc.kind === 'contents' || !h.doc.titleId) continue;
      const sent = bestSentences(afterColon(h.doc.text), terms, 2);
      const nu = new Set(terms).size;
      const need = nu <= 2 ? nu : Math.ceil((2 * nu) / 3);
      if (sent && overlap(sent, terms) >= need) {
        best = [h, sent];
        break;
      }
    }
    if (best) {
      const [h, sent] = best;
      const t = ix.corpus.titles.get(h.doc.titleId!)!;
      const label = h.doc.kind === 'chapterNote' ? `From ${t.title}, chapter ${h.doc.meta.n}` : `From the library summary of ${t.title}`;
      b.text('explain.quote', [], { terms: shown });
      b.quote(h.doc, sent, label);
      b.items([t.id]);
      return;
    }
  }
  b.decline = true;
  b.text('explain.decline', [], { terms: shown });
  const res = terms.length ? searchTitles(ix, s.corrected || u.query, terms, b, 3) : [];
  if (res.length && res[0].cov >= 0.5) {
    b.text('explain.books');
    b.items(res.map((r) => r.tid), reasonsOf(res));
  }
  if (s.topic) {
    for (const r of ix.corpus.topics.get(s.topic)?.freeResources || []) {
      if (r && typeof r === 'object' && typeof r.url === 'string' && r.url.startsWith('https://')) {
        b.chip(sanitize(r.label, 40) || 'Free resource', { type: 'open_url', url: r.url });
        break;
      }
    }
  }
};

const roadmapOf = (ix: Ix, slug: string | null): Json | null => (slug ? ix.corpus.roadmaps.find((r) => (r.slug || r.id) === slug) ?? null : null);
const stagesOf = (r: Json): Json[] => (Array.isArray(r.stages) ? r.stages : []).filter((s: Json) => s && typeof s === 'object' && typeof s.title === 'string');
const byOrder = (xs: Json[]): Json[] => [...xs].sort((a, c) => (a.order || 0) - (c.order || 0));

function roadmapFor(ix: Ix, u: Understanding, ctx: Context, b: Builder): Json | null {
  const slug = u.slots.roadmap || ctx.roadmapId;
  const r = roadmapOf(ix, slug);
  if (r) b.see(`roadmap:${slug}`);
  return r;
}
const stageOf = (r: Json, u: Understanding): Json | null => (u.slots.stage ? stagesOf(r).find((s) => s.id === u.slots.stage) ?? null : null);
function stageByNumber(r: Json, u: Understanding): Json | null {
  const st = byOrder(stagesOf(r));
  const n = u.slots.chapterN;
  return n && n > 0 && n <= st.length ? st[n - 1] : null;
}

const hRoadmapInfo: Handler = (ix, u, ctx, b) => {
  const r = roadmapFor(ix, u, ctx, b);
  if (!r) {
    const names = ix.corpus.roadmaps.map((x) => x.title);
    if (!names.length) {
      b.text('find.need_terms');
      return;
    }
    b.text('roadmap.list', [], { names: names.join('; ') });
    for (const x of ix.corpus.roadmaps.slice(0, 4)) {
      b.see(`roadmap:${x.slug || x.id}`);
      b.chip(x.title, { type: 'open_roadmap', roadmapId: x.slug || x.id });
    }
    return;
  }
  const slug = r.slug || r.id;
  const cid = `roadmap:${slug}`;
  b.cite(cid, r.title);
  const st = stageOf(r, u) || (u.slots.chapterN ? stageByNumber(r, u) : null);
  if (st) {
    b.text('roadmap.stage', [cid], { roadmap: r.title, order: st.order || '', stage: st.title, description: sanitize(st.description, 300) || 'no description yet' });
  } else {
    const stages = byOrder(stagesOf(r));
    b.text('roadmap.info', [cid], { title: r.title, summary: sanitize(r.summary, 300), stages: stages.map((s, i) => `${i + 1}. ${s.title}`).join('; ') || 'none yet' });
  }
  b.chip('Open roadmap', { type: 'open_roadmap', roadmapId: slug });
};

const hRoadmapBooks: Handler = (ix, u, ctx, b) => {
  const r = roadmapFor(ix, u, ctx, b);
  if (!r) return hRoadmapInfo(ix, u, ctx, b);
  const slug = r.slug || r.id;
  const cid = `roadmap:${slug}`;
  b.cite(cid, r.title);
  const st = stageOf(r, u) || stageByNumber(r, u);
  const stages = st ? [st] : byOrder(stagesOf(r));
  const ids: string[] = [];
  for (const s of stages) {
    for (const tid of [...(s.pinnedTitleIds || []), ...(s.suggestedTitleIds || [])]) if (ix.corpus.titles.has(tid) && !ids.includes(tid)) ids.push(tid);
  }
  const label = st ? st.title : 'all stages';
  if (ids.length) {
    b.text('roadmap.books', [cid], { roadmap: r.title, stage: label });
    b.items(ids.slice(0, 5));
  } else {
    b.text('roadmap.nobooks', [cid], { roadmap: r.title, stage: label });
  }
  b.chip('Open roadmap', { type: 'open_roadmap', roadmapId: slug });
};

const hAddStage: Handler = (ix, u, ctx, b) => {
  const r = roadmapFor(ix, u, ctx, b);
  if (!r) return hRoadmapInfo(ix, u, ctx, b);
  const slug = r.slug || r.id;
  const rt = tokenize(r.title);
  let words = (u.slots.corrected || '').split(/\s+/).filter((w) => w && !STAGE_WORDS.has(w) && !REQUEST_WORDS.has(w));
  words = words.filter((w) => !rt.includes(w) && tokenize(w).length > 0);
  let name = words.length ? titleCase(cleanTerms(words.join(' '))) : '';
  if (u.slots.stage) name = stagesOf(r).find((s) => s.id === u.slots.stage)?.title ?? name;
  if (!name) {
    b.clarify = true;
    b.text('clarify.stage');
    return;
  }
  b.cite(`roadmap:${slug}`, r.title);
  b.text('add_stage.confirm', [`roadmap:${slug}`], { stage: name, roadmap: r.title });
  b.chip('Add stage', { type: 'add_stage', roadmapId: slug, title: name, confirm: true });
};

const hRequestBook: Handler = (ix, u, _ctx, b) => {
  const s = u.slots;
  if (s.titleIds.length && s.titleExact) {
    const t = ix.corpus.titles.get(s.titleIds[0])!;
    b.text('request.held', [`title:${t.id}`], { title: t.title });
    b.items([t.id]);
    return;
  }
  const words = (s.corrected || '').split(/\s+/).filter((w) => w && !REQUEST_WORDS.has(w));
  const name = cleanTerms(words.join(' '));
  if (!name) {
    b.clarify = true;
    b.text('find.need_terms');
    return;
  }
  const terms = s.terms.filter((x) => !REQUEST_WORDS.has(x));
  const res = searchTitles(ix, name, terms, b, 3, new Set(['title']));
  if (res.length && res[0].cov >= 0.99 && terms.length) {
    b.text('request.held', [`title:${res[0].tid}`], { title: ix.corpus.titles.get(res[0].tid)!.title });
    b.items([res[0].tid]);
    return;
  }
  const nm = titleCase(name);
  b.text('request.confirm', [], { title: nm });
  b.chip('Request this book', { type: 'request_book', title: nm, confirm: true });
};

const hClubs: Handler = (ix, u, _ctx, b) => {
  const s = u.slots;
  let posts = ix.corpus.posts;
  if (s.club) {
    const f = posts.filter((p) => (ix.postDocs.get(p.id) ?? []).some((d) => d.meta.club === s.club));
    posts = f.length ? f : posts;
  }
  if (s.topic) {
    const tp = posts.filter((p) => (p.topics || []).includes(s.topic));
    posts = tp.length ? tp : posts;
  }
  const ev = posts.filter((p) => p.kind === 'event');
  const wantsEvent = s.terms.includes('event') || s.terms.includes('workshop') || s.terms.includes('hackathon');
  const chosen = (wantsEvent && ev.length ? [...ev].sort((a, c) => cmp(String(c.eventAt || ''), String(a.eventAt || ''))) : posts).slice(0, 4);
  if (!chosen.length) {
    b.text('clubs.none');
    return;
  }
  b.text('clubs.intro');
  for (const p of chosen) {
    const docs = ix.postDocs.get(p.id) ?? [];
    if (!docs.length) continue;
    const d = docs[0];
    const head = sanitize(p.excerpt, 240) || afterColon(d.text).slice(0, 240);
    let extra = '';
    if (p.kind === 'event' && (p.eventAt || p.venue)) extra = ` (${sanitize(p.eventAt, 40)} ${sanitize(p.venue, 60)})`.replace('  ', ' ');
    const club = d.meta.club || 'a club';
    b.quote(d, (head + extra).slice(0, 300), `From a ${club} ${p.kind}: ${sanitize(p.title, 100)}`);
    b.chip('Open post', { type: 'open_post', postId: p.id });
  }
};

const hWeekly: Handler = (ix, u, _ctx, b) => {
  let issues = [...ix.corpus.weekly].sort((a, c) => cmp(c.week, a.week));
  if (u.slots.week) {
    const f = issues.filter((w) => w.week === u.slots.week);
    issues = f.length ? f : issues;
  }
  if (!issues.length) {
    b.text('weekly.none');
    return;
  }
  const w = issues[0];
  b.text('weekly.issue', [], { week: w.week, title: sanitize(w.title, 100) || w.week });
  (w.items as Json[]).slice(0, 5).forEach((it, i) => {
    const d = ix.docById.get(`weekly:${w.week}#${i}`);
    if (d) {
      const src = sanitize(it.source, 40);
      b.quote(d, sanitize(d.text, 300), `From Tech Weekly ${w.week}` + (src ? ` (${src})` : ''));
    }
  });
  b.chip('Open Tech Weekly', { type: 'open_weekly', week: w.week });
};

const hLoans: Handler = (_ix, _u, _ctx, b) => {
  b.text('loans.handoff');
  b.parts.push({ type: 'handoff', target: 'my_loans', cites: [] });
  b.chip('Open my loans', { type: 'open_loans' });
};

const hGreet: Handler = (_ix, _u, _ctx, b) => {
  b.text('greet');
  for (const q of EXAMPLES) b.chip(q, { type: 'ask', q });
};

const hThanks: Handler = (_ix, _u, _ctx, b) => b.text('thanks');

const hOos: Handler = (_ix, u, _ctx, b) => {
  b.decline = true;
  b.text('decline');
  const terms = cleanTerms(u.slots.words);
  if (terms) b.chip(`Search the catalog for "${terms}"`, { type: 'search_catalog', query: terms });
};

export const HANDLERS: Record<string, Handler> = {
  find_books: hFindBooks, availability: hAvailability, locate: hLocate, about: hAbout, chapters: hChapters, explain_topic: hExplain,
  roadmap_info: hRoadmapInfo, roadmap_books: hRoadmapBooks, add_stage: hAddStage, request_book: hRequestBook, clubs_events: hClubs,
  tech_weekly: hWeekly, my_loans: hLoans, greet_help: hGreet, thanks_bye: hThanks, out_of_scope: hOos,
};

function requiredOk(u: Understanding, ctx: Context): boolean {
  const need = ({ availability: 'title', locate: 'title|topic|callno', about: 'title', chapters: 'title' } as Record<string, string>)[u.intent];
  const s = u.slots;
  if (!need) return true;
  const has: Record<string, boolean> = { title: s.titleIds.length > 0 || !!ctx.titleId || s.terms.length > 0, topic: !!s.topic, callno: !!s.callno };
  return need.split('|').some((k) => has[k]);
}

function fallbackSearch(ix: Ix, u: Understanding, ctx: Context, b: Builder): void {
  b.fallback = true;
  const s = u.slots;
  const oosP = u.ranked.find(([n]) => n === 'out_of_scope')?.[1] ?? 0;
  if (oosP >= 0.4 && !s.topic && !s.titleIds.length) return hOos(ix, u, emptyContext(), b);
  const terms = s.terms;
  if (!terms.length && !s.topic && !s.titleIds.length) {
    b.text('decline');
    b.decline = true;
    return;
  }
  if (s.topic || (s.titleIds.length && s.titleExact)) return hFindBooks(ix, u, ctx, b);
  const res = searchTitles(ix, s.corrected || u.query, terms, b);
  if (heldState(res, terms) === 'none') return notHeld(b, s.words);
  b.text('fallback.found', [], { terms: cleanTerms(s.words) });
  b.items(res.map((r) => r.tid), reasonsOf(res));
}

export function compose(ix: Ix, u: Understanding, ctx: Context, th: Thresholds = DEFAULT_THRESHOLDS): Builder {
  const b = new Builder(ix);
  if (ARITH.test(u.query)) {
    u.intent = 'out_of_scope';
    u.p = 1.0;
    u.margin = 1.0;
  }
  if (u.intent === 'out_of_scope' && u.p < th.pOos) fallbackSearch(ix, u, ctx, b);
  else if (u.p >= th.pTop && u.margin >= th.margin && requiredOk(u, ctx)) HANDLERS[u.intent](ix, u, ctx, b);
  else fallbackSearch(ix, u, ctx, b);
  if (!b.parts.length) {
    b.text('decline');
    b.decline = true;
  }
  return b;
}
