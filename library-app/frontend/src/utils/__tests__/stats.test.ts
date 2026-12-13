import fx from '../../../../seed/fixtures/parity/stats.json';
import { computeStats, levelFor, weekKey, xpForNextLevel } from '../stats';

describe('stats parity with ops/stats.py', () => {
  const cases = fx.cases as any[];
  it('has the fixture cases', () => expect(cases.length).toBeGreaterThanOrEqual(200));
  it.each(cases.map((c, i) => [i, c.set, c.today]))('case %i (set %i, %s)', (i) => {
    const c = cases[i as number];
    expect(computeStats((fx.sets as any[])[c.set], c.today)).toEqual(c.expect);
  });
});

describe('helpers', () => {
  it('ISO week keys at year end', () => {
    expect(weekKey(Date.UTC(2026, 11, 31))).toBe('2026-W53');
    expect(weekKey(Date.UTC(2027, 0, 3))).toBe('2026-W53');
    expect(weekKey(Date.UTC(2027, 0, 4))).toBe('2027-W01');
  });
  it('levels', () => {
    expect([0, 99, 100, 282, 283].map(levelFor)).toEqual([1, 1, 2, 2, 3]);
    expect(xpForNextLevel(1)).toBe(100);
  });
});
