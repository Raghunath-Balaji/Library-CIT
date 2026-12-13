// Loads the packs the assistant reads through the same pack cache the rest of the app uses (cache first, one manifest read),
// and builds the index once per app run. Imported lazily so the entry bundle does not carry the engine.
import { fetchPackText } from '../../../services/catalogRepository';
import { firestoreManifestSource } from '../../../services/packs/manifest';
import { syncPack } from '../../../services/packs/packCache';
import { defaultPackStore } from '../../../services/packs/packStore';
import { LocalAssistant } from './engine';
import { buildIndex, MAX_WEEKLY, PACK_NAMES } from './index';

let inflight: Promise<LocalAssistant> | null = null;

export function resetLocalAssistantForTests(): void {
  inflight = null;
}

export type PackLoader = (name: string) => Promise<string>;

async function defaultLoader(): Promise<{ load: PackLoader; names: string[] }> {
  const store = defaultPackStore();
  let names: string[] = [];
  try {
    names = Object.keys((await firestoreManifestSource.get())?.packs ?? {});
  } catch {
    names = [];
  }
  return { names, load: async (n) => (await syncPack(n, { manifest: firestoreManifestSource, store, fetchText: fetchPackText })).text };
}

/** `catalog` is required; every other pack that is missing or unreadable only lowers coverage. */
export async function loadPacks(load: PackLoader, manifestNames: string[]): Promise<Record<string, unknown>> {
  const weekly = manifestNames.filter((n) => n.startsWith('weekly-') && n.length > 7).sort().slice(-MAX_WEEKLY);
  const want = [...PACK_NAMES, 'assistant', ...weekly];
  const packs: Record<string, unknown> = {};
  await Promise.all(
    want.map(async (n) => {
      try {
        packs[n] = JSON.parse(await load(n));
      } catch (e) {
        if (n === 'catalog' || n === 'assistant') throw e;
      }
    }),
  );
  return packs;
}

export function getLocalAssistant(deps?: { load: PackLoader; names: string[] }): Promise<LocalAssistant> {
  if (!inflight) {
    inflight = (async () => {
      const d = deps ?? (await defaultLoader());
      const packs = await loadPacks(d.load, d.names);
      return new LocalAssistant(buildIndex(packs as Record<string, never>));
    })();
    inflight.catch(() => {
      inflight = null; // a failure is not cached: the next question tries again
    });
  }
  return inflight;
}
