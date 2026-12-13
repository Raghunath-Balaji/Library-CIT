// Port of backend/app/assistant/index.py: the on-device assistant index over the published packs (no network, no server).
import { buildCorpus, type Corpus, type Doc, type Json } from './corpus';
import { loadIntentModel, type AssistantRow, type IntentModel } from './classifier';
import { Lexicon } from './lexicon';
import { Bm25Retriever } from './retrieve';

export const PACK_NAMES = ['catalog', 'content', 'chapters', 'topics', 'hub', 'reels', 'roadmaps'] as const;
export const MAX_WEEKLY = 8; // newest issues only

export const relevantPack = (name: string): boolean => (PACK_NAMES as readonly string[]).includes(name) || (name.startsWith('weekly-') && name.length > 7);

export interface AssistantIndex {
  corpus: Corpus;
  retriever: Bm25Retriever;
  lexicon: Lexicon;
  model: IntentModel | null;
  titleDocs: Map<string, Doc[]>;
  postDocs: Map<string, Doc[]>;
  docById: Map<string, Doc>;
}

/** `packs`: pack name -> decoded pack (`{kind, rows, ...}`), including the optional `assistant` pack. */
export function buildIndex(packs: Record<string, Json>): AssistantIndex {
  const names = Object.keys(packs).filter((n) => relevantPack(n) && packs[n] && typeof packs[n] === 'object').sort();
  const weekly = names.filter((n) => n.startsWith('weekly-')).slice(-MAX_WEEKLY);
  const use: Record<string, Json> = {};
  for (const n of [...names.filter((x) => !x.startsWith('weekly-')), ...weekly]) use[n] = packs[n];
  const corpus = buildCorpus(use);
  const row: AssistantRow | undefined = packs.assistant?.rows?.[0];
  const ix: AssistantIndex = {
    corpus,
    retriever: new Bm25Retriever(corpus),
    lexicon: new Lexicon(corpus),
    model: row ? loadIntentModel(row) : null,
    titleDocs: new Map(),
    postDocs: new Map(),
    docById: new Map(),
  };
  for (const d of corpus.docs) {
    ix.docById.set(d.id, d);
    if (d.titleId) {
      if (!ix.titleDocs.has(d.titleId)) ix.titleDocs.set(d.titleId, []);
      ix.titleDocs.get(d.titleId)!.push(d);
    }
    if (d.kind === 'post') {
      const p = d.meta.post;
      if (!ix.postDocs.has(p)) ix.postDocs.set(p, []);
      ix.postDocs.get(p)!.push(d);
    }
  }
  return ix;
}
