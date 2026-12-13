import { execFileSync } from 'child_process';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { readStats, resetReads } from '../../../tests/support/readCounter';
import { requirePackPython } from '../../../tests/support/packPython';
import { adminSet, clearFirestore, createUser, signInAs } from '../../../tests/support/emulatorAuth';

jest.mock('firebase/firestore', () =>
  require('../../../tests/support/readCounter').wrapFirestore(jest.requireActual('firebase/firestore'))
);

import { FirestoreBookRepository, FirestoreLendingRepository } from '../firestoreAdapter';
import { loadCatalog, resetCatalogForTests } from '../catalogRepository';
import { memoryPackStore } from '../packs/packStore';
import { getAvailability, invalidateAvailability } from '../availabilityRepository';

const root = resolve(__dirname, '../../../..');
const xlsx = resolve(root, '../data/CIT_Library_Organized.xlsx');
const py = requirePackPython(xlsx);
const free = process.env.EXPO_PUBLIC_EDITION !== 'full';

// The free-edition open path with the REAL pack path: Python publishes the catalog pack into a Firestore bytes doc
// (FirestorePackStorage), the client reads manifest + one pack doc, gunzips with fflate. Free rules must allow it.
(free ? describe : describe.skip)('free edition: catalog pack from a Firestore document', () => {
  const books = new FirestoreBookRepository();
  const lending = new FirestoreLendingRepository();

  beforeAll(async () => {
    await createUser('alice@college.edu');
  });

  beforeEach(async () => {
    await clearFirestore();
    resetCatalogForTests();
    invalidateAvailability();
    const out = mkdtempSync(join(tmpdir(), 'packfs-'));
    execFileSync(
      py,
      [join(root, 'backend/scripts/build_packs.py'), '--out', out, '--upload', 'emulator', '--storage', 'firestore', '--write-manifest'],
      { stdio: 'pipe', env: { ...process.env, GCLOUD_PROJECT: 'demo-library', EDITION: 'free' } }
    );
    await adminSet('availability', 'cse', { counts: { T1: 2 }, backOn: {} });
    for (let i = 1; i <= 50; i++)
      await adminSet('books', `LIB1:ACC-${i}`, {
        id: `LIB1:ACC-${i}`, accNo: i, titleId: `T${(i % 20) + 1}`, title: `Title ${i}`, author: 'A', category: 'Computer Science',
        shelfId: 'SH-CS-1', row: 1, status: 'on_shelf', resourceType: 'issuable', availDept: 'cse'
      });
  }, 120000);

  it('cold open is 6 reads plus the user profile (manifest, one pack doc, 4 existing); warm open downloads no pack', async () => {
    const { uid } = await signInAs('alice@college.edu');
    await adminSet('loans', 'L1', { loanId: 'L1', studentUid: uid, status: 'active', bookId: 'LIB1:ACC-5', bookTitle: 'Title 5' });
    await adminSet('activeRequests', 'R1', { studentUid: uid, type: 'borrow', status: 'pending', bookId: 'LIB1:ACC-6' });

    const store = memoryPackStore();
    const open = async () => {
      const catalog = await loadCatalog({ store, fresh: true }); // default fetchText: fs:// resolver
      await lending.getUserActiveLoans();
      await lending.getUserPendingBorrowRequests();
      await getAvailability('cse');
      const scanned = await books.getBookById('LIB1:ACC-7');
      return { catalog, scanned };
    };

    resetReads();
    const cold = await open();
    const c = readStats();
    console.log(`FS COLD OPEN docs=${c.docs} ${JSON.stringify(c.byCollection)}`);
    expect(cold.catalog.total).toBe(4223);
    expect(cold.scanned?.accNo).toBe(7);
    expect(c.byCollection.packs).toBe(1); // one document for the whole catalog pack
    expect(c.byCollection.meta).toBe(1);
    expect(c.docs).toBeLessThanOrEqual(10);
    // The signed-in user's own profile read lands before or after the counter reset depending on timing, so it is not counted here.
    expect(c.docs - (c.byCollection.users ?? 0)).toBe(6);

    invalidateAvailability();
    resetReads();
    await open();
    const w = readStats();
    console.log(`FS WARM OPEN docs=${w.docs} ${JSON.stringify(w.byCollection)}`);
    expect(w.byCollection.packs ?? 0).toBe(0);
    expect(w.docs).toBe(5);
  });
});
