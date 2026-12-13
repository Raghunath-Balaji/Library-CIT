import { isFree } from '../../../config/edition';
import { ALL_FEATURES, applyEdition } from '../registry';
import { PARKED_ROWS } from '../registry/parked';

describe('console registry', () => {
  it('has unique kebab-case ids and complete text', () => {
    const ids = ALL_FEATURES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of ALL_FEATURES) {
      expect(r.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      for (const f of [r.name, r.phase, r.howToTry]) expect(f.trim().length).toBeGreaterThan(0);
      expect(['built', 'partial', 'not built', 'parked']).toContain(r.status);
    }
  });
  it('admin targets are admin host, the rest student host', () => {
    for (const r of ALL_FEATURES.filter((x) => x.target)) {
      expect(r.host).toBe(r.target!.startsWith('admin:') ? 'admin' : 'student');
    }
  });
  it('not built rows have no screen of their own: only a placeholder target or none', () => {
    for (const r of ALL_FEATURES.filter((x) => x.status === 'not built')) {
      expect(r.howToTry).toMatch(/Not built yet/);
      if (r.target) expect(r.target).toMatch(/^explore:/);
    }
  });
  it('lists exactly the unbuilt features', () => {
    const names = ALL_FEATURES.filter((r) => r.status === 'not built').map((r) => r.name).sort();
    expect(names).toEqual(['Reviews moderation']);
  });
  it('has at least 8 built or partial rows with a target', () => {
    expect(ALL_FEATURES.filter((r) => r.status !== 'not built' && r.target).length).toBeGreaterThanOrEqual(8);
  });
  it('parked rows: full shows them as built, free shows status parked with no screen', () => {
    for (const p of PARKED_ROWS) {
      const row = ALL_FEATURES.find((r) => r.id === p.id)!;
      expect(row.status).toBe(isFree() ? 'parked' : 'built');
      expect(row.target).toBeUndefined();
      if (isFree()) expect(row.howToTry).toMatch(/FUTURE\.md/);
    }
  });
  it('applyEdition leaves every non-parked row alone in both editions', () => {
    const plain = ALL_FEATURES.filter((r) => !r.parkedInFree);
    expect(applyEdition(plain, true)).toEqual(plain);
    expect(applyEdition(plain, false)).toEqual(plain);
    expect(applyEdition(PARKED_ROWS, false)).toEqual(PARKED_ROWS);
    expect(applyEdition(PARKED_ROWS, true).every((r) => r.status === 'parked')).toBe(true);
  });
});
