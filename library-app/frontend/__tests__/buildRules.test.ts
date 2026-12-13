import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { renderRules, validateDomain } = require('../../scripts/build-rules.cjs');
const SCRIPT = path.resolve(__dirname, '../../scripts/build-rules.cjs');

describe('validateDomain', () => {
  it('lowercases a valid domain', () => expect(validateDomain('College.EDU')).toBe('college.edu'));
  it.each(['', 'x', "a'b.edu", 'a b.edu', '@college.edu', 'college.edu/', 'a..edu', undefined])(
    'rejects %p',
    (d) => expect(() => validateDomain(d as any)).toThrow()
  );
});

describe('renderRules', () => {
  it('replaces every placeholder', () => {
    expect(renderRules('x __COLLEGE_DOMAIN__ y __COLLEGE_DOMAIN__', 'college.edu')).toBe(
      'x college.edu y college.edu'
    );
  });
});

describe('renderRules regex placeholder', () => {
  it('escapes dots for a rules string literal', () => {
    expect(renderRules("matches('[^@]+@__COLLEGE_DOMAIN_RE__')", 'cit.ac.in')).toBe("matches('[^@]+@cit\\\\.ac\\\\.in')");
  });
});

describe('CLI', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rules-'));
  it('writes both rule files from env', () => {
    execFileSync('node', [SCRIPT, '--out', tmp], { env: { ...process.env, COLLEGE_DOMAIN: 'college.edu', EDITION: 'full' } });
    for (const f of ['firestore.rules', 'storage.rules']) {
      const t = fs.readFileSync(path.join(tmp, f), 'utf8');
      expect(t).toContain('@college\\\\.edu');
      expect(t).not.toContain('__COLLEGE_DOMAIN__');
    }
  });
  it('fails without a domain', () => {
    const env = { ...process.env };
    delete env.COLLEGE_DOMAIN;
    const r = spawnSync('node', [SCRIPT, '--out', tmp], { env });
    expect(r.status).not.toBe(0);
  });
});

describe('edition blocks', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { applyEdition, parseEdition } = require('../../scripts/build-rules.cjs');
  const t = ['a', '// @free begin', 'F', '// @free end', '// @full begin', 'P', '// @full end', 'z'].join('\n');

  it('keeps only the chosen edition and drops marker lines', () => {
    expect(applyEdition(t, 'free')).toBe('a\nF\nz');
    expect(applyEdition(t, 'full')).toBe('a\nP\nz');
  });
  it('rejects unbalanced, nested and unknown markers', () => {
    expect(() => applyEdition('// @free begin\nx', 'free')).toThrow(/Unclosed/);
    expect(() => applyEdition('// @free end', 'free')).toThrow(/without a matching/);
    expect(() => applyEdition('// @free begin\n// @full begin', 'free')).toThrow(/Nested/);
    expect(() => applyEdition('// @paid begin', 'free')).toThrow(/Unknown/);
  });
  it('defaults to free and rejects unknown editions', () => {
    expect(parseEdition(undefined)).toBe('free');
    expect(parseEdition('')).toBe('free');
    expect(() => parseEdition('gold')).toThrow(/Invalid EDITION/);
  });
  it('the real template builds for both editions with no markers left, and storage rules only for full', () => {
    const run = (edition: string) => {
      const out = fs.mkdtempSync(path.join(os.tmpdir(), `rules-${edition}-`));
      execFileSync('node', [SCRIPT, '--out', out], { env: { ...process.env, COLLEGE_DOMAIN: 'college.edu', EDITION: edition } });
      return out;
    };
    const free = run('free');
    const full = run('full');
    expect(fs.existsSync(path.join(free, 'storage.rules'))).toBe(false);
    expect(fs.existsSync(path.join(full, 'storage.rules'))).toBe(true);
    const fr = fs.readFileSync(path.join(free, 'firestore.rules'), 'utf8');
    const fu = fs.readFileSync(path.join(full, 'firestore.rules'), 'utf8');
    expect(fr).not.toMatch(/@free|@full/);
    expect(fr).not.toContain('pushTokens');
    expect(fu).toContain('pushTokens');
  });
  it('an unknown EDITION is a build error', () => {
    const r = spawnSync('node', [SCRIPT, '--out', os.tmpdir()], { env: { ...process.env, COLLEGE_DOMAIN: 'college.edu', EDITION: 'gold' }, encoding: 'utf8' });
    expect(r.status).toBe(1);
  });
});
