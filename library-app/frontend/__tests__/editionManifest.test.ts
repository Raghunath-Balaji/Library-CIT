import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '../..');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const audit = require(path.join(root, 'scripts/free-edition-audit.cjs'));

describe('edition manifest and FUTURE.md', () => {
  it('manifest passes the schema and file checks', () => {
    expect(audit.checkManifest(root)).toEqual([]);
  });

  it('every manifest id has a FUTURE.md entry and vice versa', () => {
    const m = JSON.parse(fs.readFileSync(path.join(root, 'edition-manifest.json'), 'utf8'));
    const ids = audit.manifestIds(m).sort();
    const fut = audit.futureIds(fs.readFileSync(path.join(root, 'FUTURE.md'), 'utf8')).sort();
    expect(fut).toEqual(ids);
  });

  it('fails on a manifest id missing from FUTURE.md', () => {
    const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ed-'));
    fs.copyFileSync(path.join(root, 'edition-manifest.json'), path.join(tmp, 'edition-manifest.json'));
    fs.writeFileSync(path.join(tmp, 'FUTURE.md'), '# x\n## `cloud-run-api`\n## `ghost`\n');
    const errs: string[] = audit.checkManifest(tmp);
    expect(errs.some((e) => e.includes('ghost'))).toBe(true);
    expect(errs.some((e) => e.includes('no entry for manifest id cloud-scheduler'))).toBe(true);
  });
});
