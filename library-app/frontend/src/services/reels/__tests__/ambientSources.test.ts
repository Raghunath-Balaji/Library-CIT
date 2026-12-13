const mockGetDoc = jest.fn();
jest.mock('firebase/firestore', () => ({ doc: (_db: unknown, ...p: string[]) => ({ path: p.join('/') }), getDoc: (r: unknown) => mockGetDoc(r) }));
jest.mock('../../../config/firebase', () => ({ db: {} }));

import { ClipSink, resetAmbientForTests, resolveAmbientSource } from '../ambientSources';

const snap = (data: any) => ({ exists: () => data != null, data: () => data });
const memorySink = (): ClipSink & { saved: Record<string, Uint8Array> } => {
  const saved: Record<string, Uint8Array> = {};
  return { saved, cached: (id) => (saved[id] ? `file:///${id}.m4a` : null), save: (id, b) => { saved[id] = b; return `file:///${id}.m4a`; } };
};
const configWith = (tracks: unknown[]) => (ref: { path: string }) =>
  Promise.resolve(ref.path === 'config/ambient' ? snap({ tracks }) : ref.path === 'ambientClips/soft-pad'
    ? snap({ data: { toUint8Array: () => new Uint8Array([1, 2, 3]) }, contentType: 'audio/mp4' }) : snap(null));

beforeEach(() => { mockGetDoc.mockReset(); resetAmbientForTests(); });

describe('ambient sources', () => {
  it('full edition: a track with a url resolves to that url, no clip read', async () => {
    mockGetDoc.mockImplementation(configWith([{ id: 'soft-pad', url: 'https://x/y.m4a' }]));
    expect(await resolveAmbientSource('soft-pad', memorySink())).toBe('https://x/y.m4a');
    expect(mockGetDoc).toHaveBeenCalledTimes(1);
  });

  it('free edition: reads the clip doc once, caches the bytes, second unmute reads nothing', async () => {
    mockGetDoc.mockImplementation(configWith([{ id: 'soft-pad', clip: 'ambientClips/soft-pad' }]));
    const sink = memorySink();
    expect(await resolveAmbientSource('soft-pad', sink)).toBe('file:///soft-pad.m4a');
    expect(Array.from(sink.saved['soft-pad'])).toEqual([1, 2, 3]);
    expect(mockGetDoc).toHaveBeenCalledTimes(2); // config/ambient + the clip
    expect(await resolveAmbientSource('soft-pad', sink)).toBe('file:///soft-pad.m4a');
    expect(mockGetDoc).toHaveBeenCalledTimes(2);
  });

  it('unknown track, missing clip doc, bad clip path and read errors resolve to null', async () => {
    mockGetDoc.mockImplementation(configWith([{ id: 'a', clip: 'ambientClips/a' }, { id: 'b', clip: '../evil' }, { id: 'c' }]));
    const sink = memorySink();
    expect(await resolveAmbientSource('nope', sink)).toBeNull();
    expect(await resolveAmbientSource('a', sink)).toBeNull();
    expect(await resolveAmbientSource('b', sink)).toBeNull();
    expect(await resolveAmbientSource('c', sink)).toBeNull();
    resetAmbientForTests();
    mockGetDoc.mockRejectedValue(new Error('offline'));
    expect(await resolveAmbientSource('a', sink)).toBeNull();
  });
});
