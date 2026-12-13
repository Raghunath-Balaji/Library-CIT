import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

jest.mock('../../config/env', () => ({ APP_CONFIG: { BACKEND_URL: 'http://api.test' } }));
jest.mock('../../config/firebase', () => ({ auth: { currentUser: null }, db: {} }));
const mockCreateRequest = jest.fn(async (r: unknown) => ({ id: 'x', duplicate: false, voteCount: 1, r }));
const mockAddCustomStage = jest.fn(async (...a: unknown[]) => ({ ok: true, a }));
jest.mock('../../features/assistant/local/lazy', () => ({
  loadEngine: async () => require('../../features/assistant/local/loader'),
  loadRequestRepository: async () => require('../requestRepository'),
  loadRoadmapRepository: async () => require('../roadmapRepository'),
}));
jest.mock('../packs/manifest', () => ({ firestoreManifestSource: { get: async () => null } }));
jest.mock('../catalogRepository', () => ({ fetchPackText: async () => '' }));
jest.mock('../requestRepository', () => ({ createRequest: (r: unknown) => mockCreateRequest(r) }));
jest.mock('../roadmapRepository', () => ({ addCustomStage: (...a: unknown[]) => mockAddCustomStage(...a) }));

import { getLocalAssistant, loadPacks, resetLocalAssistantForTests } from '../../features/assistant/local/loader';
import { ask, isLocalFallback, runConfirmed } from '../assistantClient';

const worlds = JSON.parse(
  zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../../../../seed/fixtures/parity/assistant-world.json.gz'))).toString('utf8')
);
const loadFromWorld = async (n: string): Promise<string> => {
  if (!worlds.mock[n]) throw new Error('not published');
  return JSON.stringify(worlds.mock[n]);
};

beforeEach(() => {
  (global as any).fetch = jest.fn();
  resetLocalAssistantForTests();
  mockCreateRequest.mockClear();
  mockAddCustomStage.mockClear();
});

describeEdition('free', 'assistantClient in the free edition', () => {
  it('answers on the device: the engine reads packs through the loader and nothing touches the network', async () => {
    await getLocalAssistant({ load: loadFromWorld, names: Object.keys(worlds.mock) });
    const r = await ask('books on operating systems');
    expect(isLocalFallback(r)).toBe(false);
    if (!isLocalFallback(r)) {
      expect(r.intent).toBe('find_books');
      expect(r.index).toBe('on-device');
      expect(r.answer.some((p) => p.type === 'titles')).toBe(true);
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('a question over 300 characters is a bad_query fallback, not an exception', async () => {
    await getLocalAssistant({ load: loadFromWorld, names: [] });
    expect(await ask('x'.repeat(301))).toEqual({ fallback: 'local', reason: 'bad_query' });
  });

  it('missing optional packs only lower coverage; a missing catalog is an error', async () => {
    const packs = await loadPacks(async (n) => (n === 'catalog' || n === 'assistant' ? loadFromWorld(n) : Promise.reject(new Error('x'))), []);
    expect(Object.keys(packs).sort()).toEqual(['assistant', 'catalog']);
    await expect(loadPacks(async () => Promise.reject(new Error('offline')), [])).rejects.toThrow('offline');
  });

  it('confirmed chips use the on-device request and custom-stage paths, never the API', async () => {
    await runConfirmed({ type: 'request_book', title: 'Quantum Knitting', confirm: true });
    await runConfirmed({ type: 'add_stage', roadmapId: 'devops', title: 'Kubernetes', confirm: true });
    expect(mockCreateRequest).toHaveBeenCalledWith({ title: 'Quantum Knitting' });
    expect(mockAddCustomStage).toHaveBeenCalledWith('devops', 'Kubernetes', null);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
