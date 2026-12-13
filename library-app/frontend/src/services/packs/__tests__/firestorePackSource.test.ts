jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getDoc: jest.fn() }));
jest.mock('../../../config/firebase', () => ({ db: {} }));
import fixture from '../../../../../seed/fixtures/parity/pack.json';
import { decodePackParts, fetchFirestorePackText, isFsPackUrl, parseFsPackUrl, FsReader } from '../firestorePackSource';
import { sha256Hex } from '../sha256';
import { fetchPackText } from '../../catalogRepository';

// Bytes built by backend/scripts/export_parity_fixtures.py (Python gzip of the publisher's exact encoding).
const u8 = (b64: string) => Uint8Array.from(Buffer.from(b64, 'base64'));
const bytesLike = (b: Uint8Array) => ({ toUint8Array: () => b });

describe('fs:// pack urls', () => {
  it('recognises and parses them', () => {
    expect(isFsPackUrl('fs://packs/catalog@v12')).toBe(true);
    expect(isFsPackUrl('https://x/y')).toBe(false);
    expect(parseFsPackUrl('fs://packs/catalog@v12')).toBe('packs/catalog@v12');
    expect(() => parseFsPackUrl('fs://other/x')).toThrow();
    expect(() => parseFsPackUrl('fs://packs/a/b')).toThrow();
  });
});

describe('decode', () => {
  it('gunzips a Python-built pack to the exact text (unicode, emoji, Tamil)', () => {
    const text = decodePackParts([u8(fixture.gz)]);
    expect(text).toBe(fixture.raw);
    expect(sha256Hex(text)).toBe(fixture.sha256);
  });
  it('joins chunk parts before gunzipping', () => {
    expect(fixture.parts.length).toBeGreaterThanOrEqual(3);
    expect(decodePackParts(fixture.parts.map(u8))).toBe(fixture.raw);
  });
  it('rejects bytes that are not gzip', () => {
    expect(() => decodePackParts([new Uint8Array([1, 2, 3])])).toThrow();
  });
});

describe('fetchFirestorePackText', () => {
  const reader = (docs: Record<string, any>, reads: string[] = []): FsReader => ({
    async get(p) {
      reads.push(p);
      return docs[p] ?? null;
    }
  });

  it('single doc: exactly one read, accepts Firestore Bytes', async () => {
    const reads: string[] = [];
    const r = reader({ 'packs/hub@v1': { nChunks: 0, data: bytesLike(u8(fixture.gz)) } }, reads);
    expect(await fetchFirestorePackText('fs://packs/hub@v1', r)).toBe(fixture.raw);
    expect(reads).toEqual(['packs/hub@v1']);
  });
  it('chunked: head plus one read per chunk, in order', async () => {
    const reads: string[] = [];
    const docs: Record<string, any> = { 'packs/hub@v2': { nChunks: fixture.parts.length } };
    fixture.parts.forEach((p, i) => (docs[`packs/hub@v2/chunks/${i}`] = { i, data: bytesLike(u8(p)) }));
    expect(await fetchFirestorePackText('fs://packs/hub@v2', reader(docs, reads))).toBe(fixture.raw);
    expect(reads.length).toBe(1 + fixture.parts.length);
  });
  it('missing doc or chunk is an error', async () => {
    await expect(fetchFirestorePackText('fs://packs/none@v1', reader({}))).rejects.toThrow(/not found/);
    await expect(fetchFirestorePackText('fs://packs/h@v1', reader({ 'packs/h@v1': { nChunks: 2 } }))).rejects.toThrow(/chunk 0 missing/);
  });
});

describe('fetchPackText routes fs:// to Firestore and leaves http alone', () => {
  it('does not call fetch for fs:// urls', async () => {
    const f = jest.spyOn(globalThis as any, 'fetch').mockResolvedValue({ ok: true, text: async () => 'plain' } as any);
    await expect(fetchPackText('https://example.invalid/p.json')).resolves.toBe('plain');
    expect(f).toHaveBeenCalledTimes(1);
    await expect(fetchPackText('fs://packs/bad/path')).rejects.toThrow(/bad pack url/);
    expect(f).toHaveBeenCalledTimes(1);
    f.mockRestore();
  });
});
