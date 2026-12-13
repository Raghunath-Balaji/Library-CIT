// Port of backend/app/assistant/service.py + model.py: understand -> compose -> guard, all on the device. No network access.
import type { AskContext, AskResponse } from '../../../services/assistantClient';
import { check } from './guard';
import type { AssistantIndex } from './index';
import { compose, DEFAULT_THRESHOLDS, emptyContext, type Context, type Thresholds, type Understanding } from './policy';

export const MAX_Q = 300;

export class BadQuery extends Error {
  constructor() {
    super('bad_query');
  }
}

// Unicode "Cf" (format) characters, written out because \p{Cf} is not available in every JS engine.
const CF = /[­؀-؅؜۝܏᠎​-‏‪-‮⁠-⁤⁦-⁯﻿￹-￻]/g;
// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

export function cleanQuery(q: unknown): string {
  if (typeof q !== 'string') throw new BadQuery();
  const s = q.normalize('NFKC').replace(CTRL, '').replace(CF, '').split(/\s+/).filter(Boolean).join(' ');
  if (s.length < 1 || s.length > MAX_Q) throw new BadQuery();
  return s;
}

export interface Counters {
  asks: number;
  fallbacks: number;
  declines: number;
  notHeld: number;
  clarify: number;
  guardDrops: number;
  byIntent: Record<string, number>;
  ms: number[];
}
export const newCounters = (): Counters => ({ asks: 0, fallbacks: 0, declines: 0, notHeld: 0, clarify: 0, guardDrops: 0, byIntent: {}, ms: [] });

export class LocalAssistant {
  counters = newCounters();
  constructor(private ix: AssistantIndex, private th: Thresholds = DEFAULT_THRESHOLDS) {}

  private understand(q: string): Understanding {
    const model = this.ix.model;
    if (!model) throw new Error('assistant_pack_missing');
    const slots = this.ix.lexicon.extract(q);
    const ranked = model.predict(slots.masked);
    const margin = ranked[0][1] - (ranked.length > 1 ? ranked[1][1] : 0);
    return { intent: ranked[0][0], p: ranked[0][1], margin, slots, ranked: ranked.slice(0, 3), query: q };
  }

  private ctxOf(raw: Partial<AskContext>): Context {
    const c = this.ix.corpus;
    const tid = raw.titleId;
    const topic = raw.topic;
    const rid = raw.roadmapId;
    return {
      titleId: typeof tid === 'string' && c.titles.has(tid) ? tid : null,
      topic: typeof topic === 'string' && c.topics.has(topic) ? topic : null,
      roadmapId: typeof rid === 'string' && c.roadmaps.some((r) => (r.slug || r.id) === rid) ? rid : null,
      intent: typeof raw.intent === 'string' ? raw.intent : null,
    };
  }

  ask(qIn: unknown, context?: Partial<AskContext> | null): AskResponse {
    const text = cleanQuery(qIn);
    const t0 = Date.now();
    const ix = this.ix;
    const ctx = this.ctxOf(context ?? {});
    const u = this.understand(text);
    const b = compose(ix, u, ctx, this.th);
    const g = check(b.parts, b.seen, ix.corpus, ix.docById);
    let parts = g.parts;
    const c = this.counters;
    c.asks++;
    c.byIntent[u.intent] = (c.byIntent[u.intent] ?? 0) + 1;
    c.fallbacks += b.fallback ? 1 : 0;
    c.declines += b.decline ? 1 : 0;
    c.notHeld += b.notHeld ? 1 : 0;
    c.clarify += b.clarify ? 1 : 0;
    c.guardDrops += g.drops;
    if (!parts.length) parts = [{ type: 'text', template: 'decline', text: "I can only answer from the library's books, roadmaps, clubs and Tech Weekly.", cites: [] }];
    const cited = new Set(parts.flatMap((p) => p.cites ?? []));
    const titleIds = parts.filter((p) => p.type === 'titles').flatMap((p) => p.items.map((i: { titleId: string }) => i.titleId));
    const base = emptyContext();
    const newCtx: AskContext = {
      titleId: titleIds.length === 1 ? titleIds[0] : ctx.titleId ?? base.titleId,
      topic: u.slots.topic || ctx.topic,
      roadmapId: u.slots.roadmap || ctx.roadmapId,
      intent: u.intent,
    };
    c.ms.push(Date.now() - t0);
    if (c.ms.length > 2000) c.ms.splice(0, 1000);
    return {
      model: ix.model!.name,
      index: 'on-device',
      intent: u.intent,
      confidence: Math.round(u.p * 1000) / 1000,
      fallback: b.fallback,
      clarify: b.clarify,
      answer: parts as AskResponse['answer'],
      citations: [...b.cited].filter(([k]) => cited.has(k)).map(([, v]) => v) as AskResponse['citations'],
      chips: b.chips as AskResponse['chips'],
      context: newCtx,
      notHeld: b.notHeldTerms,
      decline: b.decline,
      guardDrops: g.drops,
    } as AskResponse;
  }
}
