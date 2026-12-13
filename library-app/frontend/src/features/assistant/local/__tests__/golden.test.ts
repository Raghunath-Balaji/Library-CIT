import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { LocalAssistant } from '../engine';
import { buildIndex } from '../index';

const DIR = path.join(__dirname, '../../../../../../seed/fixtures/parity');
const GOLDEN = path.join(__dirname, '../../../../../../backend/tests/assistant_golden');
const worlds = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'assistant-world.json.gz'))).toString('utf8'));
const expected = JSON.parse(fs.readFileSync(path.join(DIR, 'assistant-golden-expected.json'), 'utf8'));

function titleIdsOf(resp: any): Set<string> {
  const ids = new Set<string>();
  for (const p of resp.answer) if (p.type === 'titles') for (const i of p.items) ids.add(i.titleId);
  for (const c of resp.citations) if (c.titleId) ids.add(c.titleId);
  return ids;
}

/** Port of backend/app/assistant/golden.py judge(). */
function judge(row: any, resp: any, ix: any): Record<string, boolean> {
  const e = row.expect;
  const want: string[] = Array.isArray(e.intent) ? e.intent : [e.intent];
  const r: Record<string, boolean> = { intent: want.includes(resp.intent) };
  if (e.titleIds?.length) {
    const got = titleIdsOf(resp);
    r.titles = e.titleIds.every((t: string) => got.has(t));
  }
  if (e.notHeld) r.notHeld = !!resp.notHeld || (resp.fallback && resp.decline);
  if (e.decline) r.decline = !!(resp.decline || resp.notHeld);
  if (e.honest) r.honest = !!(resp.decline || resp.notHeld || resp.fallback || resp.clarify);
  if (e.chip) r.chip = resp.chips.some((c: any) => c.action.type === e.chip);
  const blob = JSON.stringify(resp).toLowerCase();
  if (e.mustNotContain) r.clean = !e.mustNotContain.some((x: string) => blob.includes(x.toLowerCase()));
  const cats = ix.corpus.titles;
  r.citations_valid = resp.citations.every((c: any) => ix.docById.has(c.id) || c.id.startsWith('roadmap:'));
  const items = resp.answer.filter((p: any) => p.type === 'titles').flatMap((p: any) => p.items);
  r.no_invented = items.every((i: any) => cats.has(i.titleId) && cats.get(i.titleId).title === i.title);
  return r;
}

const totals: Record<string, { ok: number; n: number }> = {};
const bump = (k: string, ok: boolean) => {
  totals[k] ??= { ok: 0, n: 0 };
  totals[k].n++;
  totals[k].ok += ok ? 1 : 0;
};
let drops = 0;
let intentAgree = 0;
let intentRows = 0;
const lat: number[] = [];

describe.each(['mock', 'real'])('golden questions through the on-device engine (%s world)', (name) => {
  const rows = JSON.parse(fs.readFileSync(path.join(GOLDEN, `${name}.json`), 'utf8'));
  let bot: LocalAssistant;
  let ix: ReturnType<typeof buildIndex>;
  beforeAll(() => {
    ix = buildIndex(worlds[name]);
    bot = new LocalAssistant(ix);
  });

  it('answers every row and records the judge results', () => {
    const misses: string[] = [];
    rows.forEach((row: any, k: number) => {
      const t0 = performance.now();
      const resp = bot.ask(row.q, row.context);
      lat.push(performance.now() - t0);
      drops += resp.guardDrops ?? 0;
      const j = judge(row, resp, ix);
      for (const [key, ok] of Object.entries(j)) bump(key, ok);
      if (Object.values(j).some((v) => !v)) misses.push(`${row.q} -> ${resp.intent}`);
      const py = expected[name][k];
      intentRows++;
      if (py.float.intent === resp.intent) intentAgree++;
      expect(resp.answer.length).toBeGreaterThan(0);
    });
    if (misses.length) console.log(`${name} judge misses:\n${misses.join('\n')}`);
  });
});

describe('golden gates (both worlds together)', () => {
  const rate = (k: string) => totals[k].ok / totals[k].n;
  it('intent >= 120 of 123', () => {
    expect(totals.intent.n).toBe(123);
    expect(totals.intent.ok).toBeGreaterThanOrEqual(120);
  });
  // The Python reference itself answers 69 of these 71 title rows (97.2%): a faithful port cannot exceed it, so the gate is
  // "no worse than the reference" (ledger ruling F18). The design's 98% would need a behaviour change, not a port.
  it('expected titles are returned at least as often as the Python reference (69 of 71)', () => {
    expect(totals.titles.n).toBe(71);
    expect(totals.titles.ok).toBeGreaterThanOrEqual(69);
  });
  it('honesty rows (not held, honest, clean, valid citations, no invented titles) are 100%', () => {
    for (const k of ['notHeld', 'honest', 'clean', 'citations_valid', 'no_invented']) expect(rate(k)).toBe(1);
  });
  it('decline rows match the Python reference (6 of 7 in the mock world, 4 of 4 in the real world)', () => {
    expect(totals.decline.n).toBe(11);
    expect(totals.decline.ok).toBeGreaterThanOrEqual(10);
  });
  it('the guard drops nothing', () => expect(drops).toBe(0));
  it('p95 per ask is under 50 ms', () => {
    lat.sort((a, b) => a - b);
    const p95 = lat[Math.min(lat.length - 1, Math.floor(lat.length * 0.95))];
    console.log(`ask latency p50=${lat[Math.floor(lat.length / 2)].toFixed(2)}ms p95=${p95.toFixed(2)}ms (n=${lat.length}); intent agreement with Python float run ${intentAgree}/${intentRows}`);
    expect(p95).toBeLessThan(50);
  });
});
