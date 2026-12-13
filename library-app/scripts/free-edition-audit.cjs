#!/usr/bin/env node
// Free-edition audit. F1: manifest checks only (schema, files exist, FUTURE.md parity).
// F23 extends this with the denylist scan. Usage:
//   node scripts/free-edition-audit.cjs --manifest-only [--root <dir>]
//   node scripts/free-edition-audit.cjs --write-future [--root <dir>]   (regenerates the FUTURE.md entries)
const fs = require('fs');
const path = require('path');

const VERDICTS = ['PARK', 'REPLACE'];
const COSTS = ['SPARK', 'BLAZE', '3P$', 'MODEL$'];
const ARRAYS = ['files', 'frontendFlags', 'backendRouters', 'rulesBlocks', 'enable', 'tests'];
const START = '<!-- manifest:begin -->';
const END = '<!-- manifest:end -->';

function loadManifest(root) {
  return JSON.parse(fs.readFileSync(path.join(root, 'edition-manifest.json'), 'utf8'));
}

function manifestIds(m) {
  return m.features.map((f) => f.id);
}

function futureIds(text) {
  return [...text.matchAll(/^## `([a-z0-9-]+)`/gm)].map((x) => x[1]);
}

function checkManifest(root) {
  const errors = [];
  let m;
  try {
    m = loadManifest(root);
  } catch (e) {
    return [`edition-manifest.json: ${e.message}`];
  }
  if (m.defaultEdition !== 'free') errors.push('edition-manifest.json: defaultEdition must be "free"');
  if (!Array.isArray(m.features) || m.features.length === 0) return [...errors, 'edition-manifest.json: features missing'];
  const seen = new Set();
  for (const f of m.features) {
    const where = `edition-manifest.json[${f.id}]`;
    if (!/^[a-z0-9-]+$/.test(f.id || '')) errors.push(`${where}: bad id`);
    if (seen.has(f.id)) errors.push(`${where}: duplicate id`);
    seen.add(f.id);
    if (!VERDICTS.includes(f.verdict)) errors.push(`${where}: verdict must be one of ${VERDICTS}`);
    if (!COSTS.includes(f.costClass)) errors.push(`${where}: costClass must be one of ${COSTS}`);
    for (const k of ['title', 'cost', 'reason']) if (!f[k] || typeof f[k] !== 'string') errors.push(`${where}: ${k} missing`);
    for (const k of ARRAYS) if (!Array.isArray(f[k])) errors.push(`${where}: ${k} must be an array`);
    if (Array.isArray(f.enable) && f.enable.length === 0) errors.push(`${where}: enable steps missing`);
    for (const file of f.files || []) {
      if (!fs.existsSync(path.join(root, file))) errors.push(`${where}: file not found: ${file}`);
    }
    for (const file of f.tests || []) {
      if (!fs.existsSync(path.join(root, file))) errors.push(`${where}: test not found: ${file}`);
    }
  }
  const futurePath = path.join(root, 'FUTURE.md');
  if (!fs.existsSync(futurePath)) return [...errors, 'FUTURE.md missing'];
  const fut = new Set(futureIds(fs.readFileSync(futurePath, 'utf8')));
  for (const id of seen) if (!fut.has(id)) errors.push(`FUTURE.md: no entry for manifest id ${id}`);
  for (const id of fut) if (!seen.has(id)) errors.push(`FUTURE.md: entry ${id} is not in the manifest`);
  return errors;
}

function renderFuture(m) {
  return m.features
    .map((f) => {
      const list = (a) => a.map((x) => `- ${x}`).join('\n');
      return [
        `## \`${f.id}\``,
        '',
        `**${f.title}** (${f.verdict === 'PARK' ? 'parked' : 'replaced by a free path; the paid path is dormant'}, cost class ${f.costClass})`,
        '',
        `Why parked: ${f.reason}`,
        '',
        `Cost: ${f.cost}`,
        '',
        'Files:',
        list(f.files),
        '',
        'Switch on:',
        f.enable.map((x, i) => `${i + 1}. ${x}`).join('\n'),
        '',
        f.tests.length ? `Tests that cover it today:\n${list(f.tests)}` : 'Tests that cover it today: none specific.',
        '',
      ].join('\n');
    })
    .join('\n');
}

function writeFuture(root) {
  const p = path.join(root, 'FUTURE.md');
  const text = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  const a = text.indexOf(START);
  const b = text.indexOf(END);
  if (a < 0 || b < 0) throw new Error('FUTURE.md has no manifest markers');
  const out = `${text.slice(0, a + START.length)}\n\n${renderFuture(loadManifest(root))}\n${text.slice(b)}`;
  fs.writeFileSync(p, out);
}

function main(argv) {
  const i = argv.indexOf('--root');
  const root = path.resolve(i >= 0 ? argv[i + 1] : path.join(__dirname, '..'));
  if (argv.includes('--write-future')) {
    writeFuture(root);
    return 0;
  }
  const errors = checkManifest(root);
  if (errors.length) {
    for (const e of errors) console.error(e);
    return 1;
  }
  console.log(`manifest ok: ${manifestIds(loadManifest(root)).length} features`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { checkManifest, manifestIds, futureIds, renderFuture, writeFuture };
