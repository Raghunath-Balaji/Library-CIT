// Free edition: driving the student flows must never reach a billable or paid host, nor even attempt a cloud API route.
// A recorder replaces fetch and XMLHttpRequest; apiFetch is wrapped so attempts that the edition guard blocks are still seen.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const mockAttempts: string[] = [];
const mockRequests: string[] = [];

jest.mock('../../config/env', () => ({ APP_CONFIG: { BACKEND_URL: 'https://library-api-abc.run.app', ADMIN_LOCAL: false, DATA_PROVIDER: 'firestore' } }));
jest.mock('../../config/firebase', () => ({ db: {}, auth: { currentUser: { uid: 'u1', email: 's@college.edu', getIdToken: async () => 't' } } }));
jest.mock('firebase/firestore', () => {
  const snap = { exists: () => false, data: () => undefined, id: 'x', docs: [], empty: true, size: 0, forEach: () => undefined };
  const get = async () => snap;
  const ts = (ms: number) => ({ seconds: Math.floor(ms / 1000), nanoseconds: 0, toMillis: () => ms, toDate: () => new Date(ms) });
  return {
    doc: () => ({}), collection: () => ({}), query: () => ({}), where: () => ({}), orderBy: () => ({}), limit: () => ({}), startAfter: () => ({}),
    documentId: () => 'id', getDoc: get, getDocs: get, setDoc: async () => undefined, updateDoc: async () => undefined, deleteDoc: async () => undefined,
    addDoc: async () => ({ id: 'n' }), serverTimestamp: () => 'ts', increment: (n: number) => n, arrayUnion: (...a: unknown[]) => a, onSnapshot: () => () => undefined,
    runTransaction: async (_db: unknown, f: (tx: unknown) => unknown) => f({ get, set: () => undefined, update: () => undefined, delete: () => undefined }),
    writeBatch: () => ({ set: () => undefined, update: () => undefined, delete: () => undefined, commit: async () => undefined }),
    getCountFromServer: async () => ({ data: () => ({ count: 0 }) }),
    Timestamp: { now: () => ts(Date.now()), fromMillis: ts, fromDate: (d: Date) => ts(d.getTime()) },
  };
});
jest.mock('../apiClient', () => {
  const actual = jest.requireActual('../apiClient');
  return { ...actual, apiFetch: (p: string, i?: unknown) => (mockAttempts.push(p), actual.apiFetch(p, i)) };
});
jest.mock('../../features/assistant/local/lazy', () => ({
  loadEngine: async () => require('../../features/assistant/local/loader'),
  loadRequestRepository: async () => require('../requestRepository'),
  loadRoadmapRepository: async () => require('../roadmapRepository'),
}));
jest.mock('../packs/manifest', () => ({ firestoreManifestSource: { get: async () => null } }));
jest.mock('../catalogRepository', () => ({ fetchPackText: async () => '', loadCatalog: async () => ({ byId: new Map(), rows: [] }) }));

import { getLocalAssistant, resetLocalAssistantForTests } from '../../features/assistant/local/loader';
import { apiFetch } from '../apiClient';
import { ask, runConfirmed } from '../assistantClient';
import { renewLoan } from '../loanRenewal';
import { listMyNotifications } from '../notificationRepository';
import { createRequest, listMyRequests, listTopRequests, voteRequest } from '../requestRepository';
import { addCustomStage } from '../roadmapRepository';
import { getLeaderboard, getMyStats, getNotificationPrefs } from '../statsRepository';

const ALLOWED = [/^firestore\.googleapis\.com$/, /^identitytoolkit\.googleapis\.com$/, /^securetoken\.googleapis\.com$/, /^(127\.0\.0\.1|localhost)$/, /\.(web\.app|firebaseapp\.com)$/];
const hostOf = (u: string) => new URL(u, 'https://app.web.app').hostname;
const billable = () => mockRequests.filter((u) => !ALLOWED.some((a) => a.test(hostOf(u))));

const worlds = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../../../../seed/fixtures/parity/assistant-world.json.gz'))).toString('utf8'));
const load = async (n: string) => {
  if (!worlds.mock[n]) throw new Error('not published');
  return JSON.stringify(worlds.mock[n]);
};

beforeEach(() => {
  mockAttempts.length = 0;
  mockRequests.length = 0;
  (global as any).fetch = jest.fn(async (u: string) => {
    mockRequests.push(String(u));
    return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
  });
  (global as any).XMLHttpRequest = class {
    open(_m: string, u: string) {
      mockRequests.push(String(u));
    }
    send() {}
    setRequestHeader() {}
  };
  resetLocalAssistantForTests();
});

const quietly = async (f: () => Promise<unknown>) => {
  try {
    await f();
  } catch {
    /* the stubbed Firestore holds nothing: only the requests matter here */
  }
};

describeEdition('free', 'no billable call in the free edition', () => {
  it('assistant, requests, renew, notices, stats, custom stage and confirmed chips make no network request and no cloud API attempt', async () => {
    await getLocalAssistant({ load, names: Object.keys(worlds.mock) });
    const flows: Array<() => Promise<unknown>> = [
      () => ask('books on operating systems'),
      () => ask('where is T0859'),
      () => ask('what is in the devops roadmap'),
      () => createRequest({ title: 'Quantum Knitting' }),
      () => voteRequest('quantum-knitting-1'),
      () => listTopRequests(),
      () => listMyRequests(),
      () => renewLoan('L1'),
      () => listMyNotifications(),
      () => getMyStats(),
      () => getLeaderboard(),
      () => getNotificationPrefs(),
      () => addCustomStage('devops', 'Kubernetes', null),
      () => runConfirmed({ type: 'request_book', title: 'Quantum Knitting', confirm: true }),
      () => runConfirmed({ type: 'add_stage', roadmapId: 'devops', title: 'Kubernetes', confirm: true }),
    ];
    const first = await ask('books on operating systems');
    expect((first as { intent?: string }).intent).toBe('find_books'); // the engine really ran on the device
    for (const f of flows) await quietly(f);
    expect(mockAttempts).toEqual([]);
    expect(mockRequests).toEqual([]);
    expect(billable()).toEqual([]);
  });

  describe('negative control: the recorder does catch a violation', () => {
    it('apiFetch of the assistant route is seen as an attempt (and refused before any request)', async () => {
      await expect(apiFetch('/v1/assistant/ask', { method: 'POST' })).rejects.toMatchObject({ code: 'not_in_free_edition' });
      expect(mockAttempts).toEqual(['/v1/assistant/ask']);
      expect(mockRequests).toEqual([]);
    });

    it('a direct request to a paid host is flagged, an allowed Google host is not', async () => {
      await fetch('https://exp.host/--/api/v2/push/send');
      await fetch('https://api.brevo.com/v3/smtp/email');
      await fetch('https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents');
      await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword');
      expect(billable()).toEqual(['https://exp.host/--/api/v2/push/send', 'https://api.brevo.com/v3/smtp/email']);
    });
  });
});
