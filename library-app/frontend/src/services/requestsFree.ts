// Free edition: book requests without a server. One client transaction per action; the security rules re-check the same limits
// (firestore.rules.tmpl, bookRequests / voters / users/{uid}/private/requests), so a modified client cannot exceed them.
//   bookRequests/{id}            {title, normTitle, author?, topic?, roadmapStageRef?, status, voteCount, createdAt}   (no requester)
//   bookRequests/{id}/voters/{uid}  {at}   (readable only by that uid; the ledger that stops a second vote)
//   users/{uid}/private/requests  {ids, day, dayCount}   (what this student asked for: lists "my requests" and bounds the caps)
import { collection, doc, documentId, getDoc, getDocs, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { loadCatalog } from './catalogRepository';

export const MAX_OPEN_PER_USER = 20;
export const PER_DAY = 5;

export class RequestError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'RequestError';
  }
}

const BAD = /[<>\u0000-\u001f\u007f]/;
export const normTitle = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Stable document id for a title, so the same book maps to the same request document. */
export function requestIdFor(title: string): string {
  const n = normTitle(title);
  let h = 0x811c9dc5;
  for (let i = 0; i < n.length; i++) h = Math.imul(h ^ n.charCodeAt(i), 0x01000193) >>> 0;
  return `${n.replace(/ /g, '-').slice(0, 80).replace(/-+$/, '')}-${h.toString(16).padStart(8, '0')}`;
}

function text(v: unknown, mn: number, mx: number, code: string, required = true): string | null {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (!t && !required) return null;
  if (t.length < mn || t.length > mx || BAD.test(t) || !/[A-Za-z0-9]/.test(t)) throw new RequestError(code);
  return t;
}

/** UTC day number, the same value the rules compute from request.time. */
export const dayNumber = (nowMs: number): number => Math.floor(nowMs / 86_400_000);

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new RequestError('signin');
  return uid;
}

// A concurrent writer can make the rules refuse a write built from a stale read; run the whole transaction again (bounded).
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let i = 0; i < 6; i++) {
    try {
      return await fn();
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code !== 'permission-denied' && code !== 'aborted') throw e;
      last = e;
    }
  }
  throw last;
}

export interface CreateResult { id: string; duplicate: boolean; voteCount: number }

export async function createRequestFree(
  body: { title: string; author?: string; topic?: string; roadmapStageRef?: string },
  nowMs: number = Date.now()
): Promise<CreateResult> {
  const uid = requireUid();
  const title = text(body.title, 2, 120, 'title_invalid') as string;
  const author = text(body.author, 2, 80, 'author_invalid', false);
  const topic = body.topic;
  if (topic !== undefined && !(typeof topic === 'string' && topic.length <= 60 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(topic))) throw new RequestError('topic_invalid');
  const ref = text(body.roadmapStageRef, 3, 80, 'stage_ref_invalid', false);

  const key = normTitle(title);
  const catalog = await loadCatalog();
  if (catalog.titles.some((t) => normTitle(t.title) === key)) throw new RequestError('already_in_library');

  const id = requestIdFor(title);
  const today = dayNumber(nowMs);
  return withRetry(() =>
    runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'bookRequests', id);
      const voterRef = doc(db, 'bookRequests', id, 'voters', uid);
      const privRef = doc(db, 'users', uid, 'private', 'requests');
      const [req, voter, priv] = await Promise.all([tx.get(reqRef), tx.get(voterRef), tx.get(privRef)]);
      if (req.exists()) {
        const r = req.data() as { status?: string; voteCount?: number };
        if (r.status !== 'open') throw new RequestError('request_not_open');
        if (voter.exists()) return { id, duplicate: true, voteCount: Number(r.voteCount ?? 0) };
        const count = Number(r.voteCount ?? 0) + 1;
        tx.set(voterRef, { at: serverTimestamp() });
        tx.update(reqRef, { voteCount: count });
        return { id, duplicate: true, voteCount: count };
      }
      const p = (priv.exists() ? priv.data() : {}) as { ids?: string[]; day?: number; dayCount?: number };
      const ids = Array.isArray(p.ids) ? p.ids : [];
      if (ids.length >= MAX_OPEN_PER_USER) throw new RequestError('too_many_open_requests');
      const used = p.day === today ? Number(p.dayCount ?? 0) : 0;
      if (used >= PER_DAY) throw new RequestError('rate_limited');
      tx.set(reqRef, {
        title,
        normTitle: key,
        status: 'open',
        voteCount: 1,
        createdAt: serverTimestamp(),
        ...(author ? { author } : {}),
        ...(topic ? { topic } : {}),
        ...(ref ? { roadmapStageRef: ref } : {})
      });
      tx.set(voterRef, { at: serverTimestamp() });
      tx.set(privRef, { ids: [...ids, id], day: today, dayCount: used + 1 });
      return { id, duplicate: false, voteCount: 1 };
    })
  );
}

export async function voteRequestFree(id: string): Promise<{ id: string; voteCount: number }> {
  const uid = requireUid();
  return withRetry(() =>
    runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'bookRequests', id);
      const voterRef = doc(db, 'bookRequests', id, 'voters', uid);
      const [req, voter] = await Promise.all([tx.get(reqRef), tx.get(voterRef)]);
      if (!req.exists()) throw new RequestError('request_not_found');
      const r = req.data() as { status?: string; voteCount?: number };
      if (r.status !== 'open') throw new RequestError('request_not_open');
      if (voter.exists()) throw new RequestError('already_voted');
      const count = Number(r.voteCount ?? 0) + 1;
      tx.set(voterRef, { at: serverTimestamp() });
      tx.update(reqRef, { voteCount: count });
      return { id, voteCount: count };
    })
  );
}

/** The student's own requests: ids from the private list, then the request documents (30 per `in` query). */
export async function listMyRequestsFree(): Promise<Record<string, any>[]> {
  const uid = requireUid();
  const priv = await getDoc(doc(db, 'users', uid, 'private', 'requests'));
  const ids: string[] = priv.exists() && Array.isArray(priv.data()?.ids) ? (priv.data() as { ids: string[] }).ids : [];
  const out: Record<string, any>[] = [];
  for (let i = 0; i < ids.length; i += 30) {
    const snap = await getDocs(query(collection(db, 'bookRequests'), where(documentId(), 'in', ids.slice(i, i + 30))));
    snap.docs.forEach((d) => out.push({ id: d.id, ...d.data() }));
  }
  const at = (r: Record<string, any>) => (typeof r.createdAt?.toMillis === 'function' ? r.createdAt.toMillis() : 0);
  return out.sort((a, b) => at(b) - at(a)).slice(0, 30);
}
