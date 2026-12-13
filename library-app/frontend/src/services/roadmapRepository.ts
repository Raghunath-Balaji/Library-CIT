import { doc, getDoc, runTransaction, setDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { APP_CONFIG } from '../config/env';
import { apiFetch } from './apiClient';
import { isFree } from '../config/edition';
import { loadCatalog } from './catalogRepository';
import { getTopicRows } from './contentRepository';
import { getAvailability } from './availabilityRepository';
import { corpusFromCatalog, suggestStage } from '../utils/stageSuggest';
import { fetchPackText } from './catalogRepository';
import { firestoreManifestSource } from './packs/manifest';
import { syncPack } from './packs/packCache';
import { defaultPackStore } from './packs/packStore';

export type Coverage = 'good' | 'thin' | 'dated' | 'none';
export type StageStatus = 'todo' | 'doing' | 'done';

export interface FreeResource { label: string; url: string; kind?: string }
export interface Stage {
  id: string;
  title: string;
  description?: string;
  topics: string[];
  outcomes: string[];
  pinnedTitleIds: string[];
  suggestedTitleIds: string[];
  coverage: Coverage;
  freeResources: FreeResource[];
  estHours?: number;
}
export interface Roadmap {
  id: string;
  title: string;
  domain?: string;
  summary?: string;
  level?: string;
  estWeeks?: number;
  sample: boolean;
  stages: Stage[];
}
/** A student's private stage, as written by POST /v1/roadmaps/custom-stage. */
export interface CustomStage {
  id: string;
  title: string;
  afterStageId: string | null;
  topics: string[];
  suggestedTitleIds: string[];
  coverage: Coverage;
  freeResources: FreeResource[];
}
export interface RoadmapProgress {
  status: Record<string, StageStatus>;
  custom: CustomStage[];
}
export interface BookLine { id: string; title: string; authors: string[]; year?: number; copies: number; available: number; backOn?: string | null }
export interface CustomStageResult {
  stage: CustomStage;
  books: BookLine[];
  request: { title: string; topic: string | null; roadmapStageRef: string } | null;
}

/** One row of a stage list: a library stage or one of the student's own. */
export type StageRow = (Stage & { custom?: false }) | (CustomStage & { custom: true; description?: string; outcomes: string[]; pinnedTitleIds: string[] });

const COVERAGES: Coverage[] = ['good', 'thin', 'dated', 'none'];
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const links = (v: unknown): FreeResource[] =>
  Array.isArray(v) ? v.filter((r): r is FreeResource => !!r && typeof r.label === 'string' && typeof r.url === 'string' && /^https:\/\//.test(r.url)) : [];

/** Defensive decode of one pack row; rows without an id or title are dropped by the caller. */
export function decodeRoadmap(row: Record<string, any>): Roadmap | null {
  const id = typeof row.id === 'string' ? row.id : typeof row.slug === 'string' ? row.slug : '';
  if (!id || typeof row.title !== 'string' || !Array.isArray(row.stages)) return null;
  const stages: Stage[] = [];
  for (const s of row.stages) {
    if (!s || typeof s.id !== 'string' || typeof s.title !== 'string') continue;
    stages.push({
      id: s.id,
      title: s.title,
      description: typeof s.description === 'string' ? s.description : undefined,
      topics: strs(s.topics),
      outcomes: strs(s.outcomes),
      pinnedTitleIds: strs(s.pinnedTitleIds),
      suggestedTitleIds: strs(s.suggestedTitleIds),
      coverage: COVERAGES.includes(s.coverage) ? s.coverage : 'none',
      freeResources: links(s.freeResources),
      estHours: typeof s.estHours === 'number' ? s.estHours : undefined
    });
  }
  return {
    id,
    title: row.title,
    domain: typeof row.domain === 'string' ? row.domain : undefined,
    summary: typeof row.summary === 'string' ? row.summary : undefined,
    level: typeof row.level === 'string' ? row.level : undefined,
    estWeeks: typeof row.estWeeks === 'number' ? row.estWeeks : undefined,
    sample: row.sample === true,
    stages
  };
}

export function decodeRoadmapsPack(text: string): Roadmap[] {
  const pack = JSON.parse(text) as { schema: number; rows?: Record<string, any>[] };
  if (pack.schema !== 1 || !Array.isArray(pack.rows)) throw new Error('unsupported roadmaps pack');
  return pack.rows.map(decodeRoadmap).filter((r): r is Roadmap => r !== null);
}

export interface RoadmapDeps { loadPack?: () => Promise<string> }
let cached: Promise<Roadmap[]> | null = null;
export function resetRoadmapsForTests(): void { cached = null; }

async function defaultLoadPack(): Promise<string> {
  if (APP_CONFIG.DATA_PROVIDER !== 'firestore') throw new Error('packs are only read with the firestore provider');
  return (await syncPack('roadmaps', { manifest: firestoreManifestSource, store: defaultPackStore(), fetchText: fetchPackText })).text;
}

/** The published roadmaps pack, parsed once per app run (a failure is not cached). */
export function loadRoadmaps(deps: RoadmapDeps = {}): Promise<Roadmap[]> {
  if (!cached) {
    cached = (deps.loadPack ?? defaultLoadPack)().then(decodeRoadmapsPack);
    cached.catch(() => { cached = null; });
  }
  return cached;
}

/** Library stages in order with each custom stage after the stage it names (or at the end). */
export function mergeStages(stages: Stage[], custom: CustomStage[]): StageRow[] {
  const out: StageRow[] = [];
  const after = (id: string | null) => custom.filter((c) => (c.afterStageId ?? null) === id);
  for (const s of stages) {
    out.push({ ...s, custom: false });
    for (const c of after(s.id)) out.push({ ...c, custom: true, outcomes: [], pinnedTitleIds: [] });
  }
  const known = new Set(stages.map((s) => s.id));
  for (const c of custom) if (c.afterStageId !== null && !known.has(c.afterStageId)) out.push({ ...c, custom: true, outcomes: [], pinnedTitleIds: [] });
  for (const c of after(null)) out.push({ ...c, custom: true, outcomes: [], pinnedTitleIds: [] });
  return out;
}

/** Books of a stage: pinned first, then suggested, no repeats. */
export const stageTitleIds = (s: { pinnedTitleIds?: string[]; suggestedTitleIds: string[] }): string[] =>
  [...new Set([...(s.pinnedTitleIds ?? []), ...s.suggestedTitleIds])];

export function countDone(rows: { id: string }[], status: Record<string, StageStatus>): { done: number; total: number } {
  return { done: rows.filter((r) => status[r.id] === 'done').length, total: rows.length };
}

export const COVERAGE_TEXT: Record<Coverage, string> = {
  good: 'Well covered',
  thin: 'Thin: few copies',
  dated: 'Dated: old editions',
  none: 'Not in the library'
};

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Please sign in again.');
  return uid;
}
const progressRef = (uid: string) => doc(db, 'users', uid, 'private', 'roadmapProgress');

const STATUSES: StageStatus[] = ['todo', 'doing', 'done'];

/** One doc read: the student's progress and custom stages for a roadmap (empty when none). */
export async function getProgress(roadmapId: string): Promise<RoadmapProgress> {
  const snap = await getDoc(progressRef(requireUid()));
  const mine = snap.exists() ? (snap.data() as any)?.roadmaps?.[roadmapId] : undefined;
  const status: Record<string, StageStatus> = {};
  for (const [k, v] of Object.entries((mine?.progress ?? {}) as Record<string, unknown>)) if (STATUSES.includes(v as StageStatus)) status[k] = v as StageStatus;
  const custom: CustomStage[] = Array.isArray(mine?.custom)
    ? mine.custom.filter((c: any) => c && typeof c.id === 'string' && typeof c.title === 'string').map((c: any) => ({
        id: c.id, title: c.title, afterStageId: typeof c.afterStageId === 'string' ? c.afterStageId : null, topics: strs(c.topics),
        suggestedTitleIds: strs(c.suggestedTitleIds), coverage: COVERAGES.includes(c.coverage) ? c.coverage : 'none', freeResources: links(c.freeResources)
      }))
    : [];
  return { status, custom };
}

/** Merge-writes one stage status (users/{uid}/private is owner-writable); never touches the server-written custom stages. */
export async function setStageStatus(roadmapId: string, stageId: string, status: StageStatus, now: Date = new Date()): Promise<void> {
  await setDoc(progressRef(requireUid()), { roadmaps: { [roadmapId]: { progress: { [stageId]: status }, lastActiveAt: now.toISOString() } } }, { merge: true });
}

const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const MAX_CUSTOM_PER_ROADMAP = 5;
const BAD_TEXT = /[<>\u0000-\u001f\u007f]/;

class CustomStageFailure extends Error {
  constructor(public code: string) {
    super(code);
  }
}

/**
 * Free edition: the device suggests books for the student's own stage (same BM25 + topic rules as the server, utils/stageSuggest.ts,
 * over the catalog titles and topics packs) and writes it to users/{uid}/private/roadmapProgress itself.
 */
async function addCustomStageOnDevice(roadmapId: string, titleIn: string, afterStageId: string | null, now: Date = new Date()): Promise<CustomStageResult> {
  const uid = requireUid();
  const title = typeof titleIn === 'string' ? titleIn.replace(/\s+/g, ' ').trim() : '';
  if (title.length < 2 || title.length > 60 || BAD_TEXT.test(title) || !/[A-Za-z0-9]/.test(title)) throw new CustomStageFailure('title_invalid');
  const rm = (await loadRoadmaps()).find((r) => r.id === roadmapId);
  if (!rm) throw new CustomStageFailure('roadmap_not_found');
  if (afterStageId !== null && !rm.stages.some((s) => s.id === afterStageId)) throw new CustomStageFailure('after_stage_invalid');
  const [catalog, topicRows] = await Promise.all([loadCatalog(), getTopicRows()]);
  const corpus = corpusFromCatalog(
    catalog.titles.map((t) => ({ id: t.id, title: t.title, year: t.year, copies: t.copies, topics: t.topics })),
    topicRows as any[]
  );
  const topics = corpus.resolveTopics(title);
  const res = suggestStage({ title, description: '' }, corpus, now.getFullYear(), topics);
  const resources: FreeResource[] = [];
  for (const slug of topics) {
    for (const r of links((corpus.topicRows.get(slug) as any)?.freeResources)) if (!resources.some((x) => x.url === r.url && x.label === r.label)) resources.push(r);
  }
  const stage: CustomStage = {
    id: `c-${Math.random().toString(16).slice(2, 10).padEnd(8, '0')}`,
    title,
    afterStageId,
    topics,
    suggestedTitleIds: res.suggested,
    coverage: res.coverage,
    freeResources: resources.slice(0, 5)
  };
  const ref = progressRef(uid);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const have: unknown[] = (snap.exists() ? (snap.data() as any)?.roadmaps?.[roadmapId]?.custom : null) ?? [];
    if (have.length >= MAX_CUSTOM_PER_ROADMAP) throw new CustomStageFailure('custom_stage_limit');
    tx.set(ref, { roadmaps: { [roadmapId]: { custom: [...have, { ...stage, createdAt: now.toISOString() }], lastActiveAt: now.toISOString() } } }, { merge: true });
  });
  const books: BookLine[] = [];
  for (const id of res.suggested) {
    const t = catalog.getTitle(id);
    if (!t) continue;
    let available = 0;
    let backOn: string | null | undefined;
    try {
      const a = await getAvailability(catalog.availDeptOf(t));
      available = a.counts[id] ?? 0;
      backOn = a.backOn[id];
    } catch {
      // without live availability the line shows the catalog count only
    }
    books.push({ id, title: t.title, authors: t.authors, year: t.year, copies: t.copies, available, backOn });
  }
  return {
    stage,
    books,
    request: res.coverage === 'none' || res.coverage === 'dated' ? { title, topic: topics[0] ?? null, roadmapStageRef: `${roadmapId}/${stage.id}` } : null
  };
}

export function addCustomStage(roadmapId: string, title: string, afterStageId: string | null): Promise<CustomStageResult> {
  if (isFree()) return addCustomStageOnDevice(roadmapId, title, afterStageId);
  return apiFetch<CustomStageResult>('/v1/roadmaps/custom-stage', json({ roadmapId, title, afterStageId }));
}

/** Human text for the API error codes of the custom-stage route. */
export function customStageError(e: unknown): string {
  const code = (e as { code?: string })?.code;
  const map: Record<string, string> = {
    title_invalid: 'Use 2 to 60 letters or numbers for the stage name.',
    custom_stage_limit: 'You can add at most 5 stages to one roadmap.',
    rate_limited: 'Too many tries. Wait a minute and try again.',
    roadmap_not_found: 'This roadmap is no longer published.',
    after_stage_invalid: 'That stage is not in this roadmap.',
    suggestions_unavailable: 'Book suggestions are not available yet. Try again later.',
    network: 'No connection. Try again.',
    timeout: 'The server took too long. Try again.'
  };
  return (code && map[code]) || 'Could not add the stage.';
}
