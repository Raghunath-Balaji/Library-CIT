import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, getDocs, query, Timestamp, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import type { StudentLoan } from '../types';

/**
 * The student's loans, cached on the device and refreshed incrementally (free edition: no server computes anything for them).
 * First sync reads all of the student's loans; later syncs read only loans written since the last one
 * (`studentUid == me and updatedAt > lastSync`, index loans(studentUid, updatedAt)). When nothing changed the query returns
 * no document, which Firestore bills as one read. Loans without updatedAt (older ones) are only seen by the first sync.
 */
export interface TsLike { seconds: number; nanoseconds: number }
export type CachedLoan = Omit<StudentLoan, 'updatedAt' | 'dueAtTs'> & { updatedAt?: TsLike; dueAtTs?: TsLike };

export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}
export const asyncKV: KV = { get: (k) => AsyncStorage.getItem(k), set: (k, v) => AsyncStorage.setItem(k, v) };

export type FetchLoans = (uid: string, since: TsLike | null) => Promise<Array<Record<string, any>>>;

export const firestoreFetchLoans: FetchLoans = async (uid, since) => {
  const base = collection(db, 'loans');
  const q = since
    ? query(base, where('studentUid', '==', uid), where('updatedAt', '>', new Timestamp(since.seconds, since.nanoseconds)))
    : query(base, where('studentUid', '==', uid));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
};

interface Cache {
  lastSync: TsLike | null;
  loans: Record<string, CachedLoan>;
}

const key = (uid: string) => `myLoans:v1:${uid}`;
const isTs = (v: any): v is TsLike => !!v && typeof v.seconds === 'number' && typeof v.nanoseconds === 'number';
const cmp = (a: TsLike, b: TsLike) => a.seconds - b.seconds || a.nanoseconds - b.nanoseconds;
const plain = (v: any): TsLike | undefined => (isTs(v) ? { seconds: v.seconds, nanoseconds: v.nanoseconds } : undefined);

function toCached(raw: Record<string, any>): CachedLoan {
  const { updatedAt, dueAtTs, ...rest } = raw;
  const out: CachedLoan = { ...(rest as CachedLoan) };
  const u = plain(updatedAt);
  const d = plain(dueAtTs);
  if (u) out.updatedAt = u;
  if (d) out.dueAtTs = d;
  return out;
}

async function load(kv: KV, uid: string): Promise<Cache> {
  try {
    const raw = await kv.get(key(uid));
    if (raw) {
      const c = JSON.parse(raw) as Cache;
      if (c && typeof c.loans === 'object') return { lastSync: isTs(c.lastSync) ? c.lastSync : null, loans: c.loans };
    }
  } catch {
    // fall through to a full sync
  }
  return { lastSync: null, loans: {} };
}

export interface SyncResult {
  loans: CachedLoan[];
  /** Documents returned by the query this time (an empty result is still billed as one read). */
  fetched: number;
  full: boolean;
}

/** Newest first by issue date. */
export async function syncMyLoans(uid: string, deps: { kv?: KV; fetch?: FetchLoans } = {}): Promise<SyncResult> {
  const kv = deps.kv ?? asyncKV;
  const fetchLoans = deps.fetch ?? firestoreFetchLoans;
  const cache = await load(kv, uid);
  const full = cache.lastSync === null;
  const rows = await fetchLoans(uid, cache.lastSync);
  let last = cache.lastSync;
  for (const r of rows) {
    const c = toCached(r);
    if (!c.loanId) continue;
    cache.loans[c.loanId] = c;
    if (c.updatedAt && (!last || cmp(c.updatedAt, last) > 0)) last = c.updatedAt;
  }
  // No loan had updatedAt (none yet, or only older ones): sync from the epoch so any later write is still picked up
  // without trusting the device clock.
  cache.lastSync = last ?? { seconds: 1, nanoseconds: 0 };
  await kv.set(key(uid), JSON.stringify(cache));
  const loans = Object.values(cache.loans).sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));
  return { loans, fetched: rows.length, full };
}

export async function clearMyLoansCache(uid: string, kv: KV = asyncKV): Promise<void> {
  await kv.set(key(uid), '');
}
