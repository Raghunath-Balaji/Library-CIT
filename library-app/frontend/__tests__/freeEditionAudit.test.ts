import fs from 'fs';
import os from 'os';
import path from 'path';

const root = path.resolve(__dirname, '../..');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const audit = require(path.join(root, 'scripts/free-edition-audit.cjs'));

/** A tiny repo: one free entry, one free module, one parked module, plus valid config. */
function fixture(files: Record<string, string>): string {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-'));
  const manifest = {
    schemaVersion: 1,
    defaultEdition: 'free',
    features: [
      {
        id: 'push', title: 'Push', verdict: 'PARK', costClass: '3P$', files: ['backend/app/parked.py'], frontendFlags: [], backendRouters: [],
        rulesBlocks: [], cost: 'x', reason: 'x', enable: ['x'], tests: [],
      },
    ],
  };
  const base: Record<string, string> = {
    'edition-manifest.json': JSON.stringify(manifest),
    'FUTURE.md': '# f\n## `push`\n',
    'firebase.json': JSON.stringify({ firestore: {}, hosting: {} }),
    'frontend/eas.json': JSON.stringify({ build: { production: { env: { EXPO_PUBLIC_EDITION: 'free' } } } }),
    'frontend/App.tsx': "import './src/free';\n",
    'frontend/src/free.ts': 'export const a = 1;\n',
    'backend/admin_local.py': 'from app import free\n',
    'backend/app/free.py': 'A = 1\n',
    'backend/app/parked.py': 'A = 1\n',
    ...files,
  };
  for (const [rel, text] of Object.entries(base)) {
    fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    fs.writeFileSync(path.join(tmp, rel), text);
  }
  return tmp;
}

describe('free-edition audit', () => {
  it('is green on the real tree', () => {
    expect(audit.audit(root)).toEqual([]);
  });

  it('is green on a clean fixture', () => {
    expect(audit.audit(fixture({}))).toEqual([]);
  });

  it('fails when exp.host appears in a free file, naming file:line', () => {
    const errs: string[] = audit.audit(fixture({ 'frontend/src/free.ts': "export const a = 1;\nfetch('https://exp.host/x');\n" }));
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatch(/^frontend\/src\/free\.ts:2: /);
  });

  it('passes when exp.host appears in a parked file the free build does not import', () => {
    expect(audit.audit(fixture({ 'backend/app/parked.py': "URL = 'https://exp.host/x'\n" }))).toEqual([]);
  });

  it('fails when a parked file with a hit is imported statically by the free build', () => {
    const errs: string[] = audit.audit(fixture({ 'backend/app/parked.py': "URL = 'https://exp.host/x'\n", 'backend/app/free.py': 'from app import parked\n' }));
    expect(errs.some((e) => e.startsWith('backend/app/parked.py:1') && e.includes('imports statically'))).toBe(true);
  });

  it('accepts that import inside an edition guard', () => {
    const free = 'def f(edition):\n    if edition.is_full():\n        from app import parked\n';
    expect(audit.audit(fixture({ 'backend/app/parked.py': "URL = 'https://exp.host/x'\n", 'backend/app/free.py': free }))).toEqual([]);
  });

  it('honours audit:allow on the line or the line above, and allow-file in the header', () => {
    const f1 = fixture({ 'frontend/src/free.ts': "// audit:allow label text\nexport const a = 'brevo';\n" });
    expect(audit.audit(f1)).toEqual([]);
    const f2 = fixture({ 'frontend/src/free.ts': "// audit:allow-file reviewed\nexport const a = 'brevo';\nexport const b = 'exp.host';\n" });
    expect(audit.audit(f2)).toEqual([]);
  });

  it('fails on functions or storage in firebase.json, a full eas profile, and a full .env.example default', () => {
    const errs: string[] = audit.audit(
      fixture({
        'firebase.json': JSON.stringify({ functions: [{}], storage: {} }),
        'frontend/eas.json': JSON.stringify({ build: { production: { env: { EXPO_PUBLIC_EDITION: 'full' } } } }),
        'frontend/.env.example': 'EXPO_PUBLIC_EDITION=full\n',
      }),
    );
    expect(errs.join('\n')).toMatch(/firebase\.json: has "functions"/);
    expect(errs.join('\n')).toMatch(/firebase\.json: has "storage"/);
    expect(errs.join('\n')).toMatch(/eas\.json: build profile production/);
    expect(errs.join('\n')).toMatch(/\.env\.example:1: EXPO_PUBLIC_EDITION must default to free/);
  });

  it('fails when FUTURE.md and the manifest disagree', () => {
    const errs: string[] = audit.audit(fixture({ 'FUTURE.md': '# f\n## `ghost`\n' }));
    expect(errs.some((e) => e.includes('ghost'))).toBe(true);
  });
});
