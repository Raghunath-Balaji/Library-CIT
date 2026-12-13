/**
 * Search-kind plug-in registry (contract for lanes V6 to V8 and the search upgrade).
 *
 * The search pack is built on the server from one doc shape, `SearchDoc`, produced by per-kind builders registered in
 * `backend/app/packs/search_kinds.py`. This file is the client half: how a result of a kind is labelled, ordered and opened.
 *
 * To add a kind, a lane puts a `SearchKind` in its own `kinds/vN.ts` (`KINDS_VN`). Nothing else is edited:
 * `kinds/index.ts` registers every lane array once. `kind` is a short lowercase id (`post`, `reel`, `stage`, `weekly`),
 * unique across the app; registering a duplicate throws. Results of unregistered kinds are dropped by `groupByKind`.
 */
export interface SearchDoc {
  kind: string;
  id: string;
  title: string;
  text: string;
  topics: string[];
  titleId?: string;
  parent?: string;
}

export interface SearchKind {
  kind: string;
  /** Group heading, e.g. "Articles and podcasts". */
  label: string;
  /** Group order in the results (lower first). Books are 0. */
  order: number;
  /** Where a tap goes: an ExploreStack route key plus params. */
  open(doc: SearchDoc): { route: string; params?: Record<string, unknown> };
}

const kinds = new Map<string, SearchKind>();

export function registerSearchKind(k: SearchKind): void {
  if (!/^[a-z][a-z0-9-]*$/.test(k.kind)) throw new Error(`invalid search kind id: ${k.kind}`);
  if (kinds.has(k.kind)) throw new Error(`search kind already registered: ${k.kind}`);
  kinds.set(k.kind, k);
}

export function getSearchKinds(): SearchKind[] {
  return [...kinds.values()].sort((a, b) => a.order - b.order || a.kind.localeCompare(b.kind));
}

/** Tests only. */
export function resetSearchKinds(): void {
  kinds.clear();
}

export function groupByKind(docs: SearchDoc[]): { kind: SearchKind; docs: SearchDoc[] }[] {
  return getSearchKinds()
    .map((kind) => ({ kind, docs: docs.filter((d) => d.kind === kind.kind) }))
    .filter((g) => g.docs.length > 0);
}
