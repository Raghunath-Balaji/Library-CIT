import { doc, getDoc } from 'firebase/firestore';
import { gunzipSync, strFromU8 } from 'fflate';
import { db } from '../../config/firebase';

/**
 * Free edition pack source: packs live in Firestore documents (no Cloud Storage).
 * Manifest url `fs://packs/<name>@v<v>` -> doc `packs/<name>@v<v>` with `data` (gzipped bytes), or, when
 * `nChunks > 0`, `packs/<name>@v<v>/chunks/<i>` (see backend/app/packs/firestore_storage.py).
 */
export const FS_PREFIX = 'fs://';

export const isFsPackUrl = (url: string): boolean => url.startsWith(FS_PREFIX);

type BytesLike = Uint8Array | { toUint8Array(): Uint8Array };
const toU8 = (b: BytesLike): Uint8Array => (b instanceof Uint8Array ? b : b.toUint8Array());

export function parseFsPackUrl(url: string): string {
  const m = /^fs:\/\/(packs\/[^/?#]+)$/.exec(url);
  if (!m) throw new Error(`bad pack url: ${url}`);
  return m[1];
}

/** Concatenate the gzipped parts, gunzip, decode UTF-8. */
export function decodePackParts(parts: Uint8Array[]): string {
  let n = 0;
  for (const p of parts) n += p.length;
  const all = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  return strFromU8(gunzipSync(all));
}

export interface FsReader {
  get(path: string): Promise<Record<string, any> | null>;
}

export const firestoreReader: FsReader = {
  async get(path) {
    const snap = await getDoc(doc(db, path));
    return snap.exists() ? (snap.data() as Record<string, any>) : null;
  }
};

/** One read for a pack under 750 KB gzipped (all of today's packs); 1 + nChunks reads above that. */
export async function fetchFirestorePackText(url: string, reader: FsReader = firestoreReader): Promise<string> {
  const path = parseFsPackUrl(url);
  const head = await reader.get(path);
  if (!head) throw new Error(`pack document not found: ${path}`);
  const n = Number(head.nChunks ?? 0);
  if (!n) return decodePackParts([toU8(head.data)]);
  const chunks = await Promise.all(Array.from({ length: n }, (_, i) => reader.get(`${path}/chunks/${i}`)));
  return decodePackParts(chunks.map((c, i) => {
    if (!c) throw new Error(`pack chunk ${i} missing: ${path}`);
    return toU8(c.data);
  }));
}
