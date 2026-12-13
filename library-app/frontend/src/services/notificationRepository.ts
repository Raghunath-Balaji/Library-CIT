import { collection, doc, getDocs, limit, orderBy, query, updateDoc, where } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth, db } from '../config/firebase';
import { isFree } from '../config/edition';
import { syncMyLoans } from './myLoans';
import { computeNotices } from '../utils/notices';
import { DEFAULT_RULES, istToday, rulesFromDoc } from '../utils/renewal';
import { doc as docRef, getDoc } from 'firebase/firestore';

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  loanId?: string | null;
  createdAt: string;
  readAt: string | null;
}

const PAGE = 30;

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Please sign in again.');
  return uid;
}

export const unreadCount = (items: AppNotification[]) => items.filter((n) => !n.readAt).length;

const readKey = (uid: string) => `notices:read:${uid}`;

async function readSet(uid: string): Promise<Record<string, string>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(readKey(uid))) || '{}');
  } catch {
    return {};
  }
}

/**
 * Free edition: notices are computed on the device from the student's loans (utils/notices.ts); nothing is written to Firestore.
 * Read state lives in AsyncStorage keyed by notice id (the id includes the due day, so a renewal raises a new notice).
 */
async function listComputedNotices(now: Date): Promise<AppNotification[]> {
  const uid = requireUid();
  const [{ loans }, read] = await Promise.all([syncMyLoans(uid), readSet(uid)]);
  let rules = DEFAULT_RULES;
  try {
    const snap = await getDoc(docRef(db, 'config', 'rules'));
    rules = rulesFromDoc(snap.exists() ? (snap.data() as Record<string, unknown>) : null);
  } catch {
    // rules unreadable: the defaults match the server's
  }
  return computeNotices(loans as any[], istToday(now.getTime()), rules).map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    loanId: n.loanId,
    createdAt: now.toISOString(),
    readAt: read[n.id] ?? null
  }));
}

/** One query of the student's latest 30 notices (newest first); no live listener. Free edition: computed on the device. */
export async function listMyNotifications(now: Date = new Date()): Promise<AppNotification[]> {
  if (isFree()) return listComputedNotices(now);
  const snap = await getDocs(
    query(collection(db, 'notifications'), where('uid', '==', requireUid()), orderBy('createdAt', 'desc'), limit(PAGE))
  );
  return snap.docs.map((d) => {
    const v = d.data() as Record<string, any>;
    return {
      id: d.id,
      type: String(v.type ?? ''),
      title: String(v.title ?? ''),
      body: String(v.body ?? ''),
      loanId: v.loanId ?? null,
      createdAt: String(v.createdAt ?? ''),
      readAt: v.readAt ? String(v.readAt) : null
    };
  });
}

export async function markNotificationRead(id: string, now: Date = new Date()): Promise<void> {
  if (isFree()) {
    const uid = requireUid();
    const read = await readSet(uid);
    read[id] = now.toISOString();
    await AsyncStorage.setItem(readKey(uid), JSON.stringify(read));
    return;
  }
  await updateDoc(doc(db, 'notifications', id), { readAt: now.toISOString() });
}
