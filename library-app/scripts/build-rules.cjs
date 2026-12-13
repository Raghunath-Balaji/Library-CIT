#!/usr/bin/env node
// Renders firestore.rules / storage.rules from the *.tmpl files.
// Single source of truth for the college domain: the COLLEGE_DOMAIN env var (or --domain).
// The same value should feed EXPO_PUBLIC_COLLEGE_DOMAIN (client hint) and backend COLLEGE_DOMAIN.
const fs = require('fs');
const path = require('path');

const PLACEHOLDER = '__COLLEGE_DOMAIN__';
const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

function validateDomain(domain) {
  const d = typeof domain === 'string' ? domain.trim().toLowerCase() : '';
  if (!DOMAIN_RE.test(d)) {
    throw new Error(`Invalid or missing COLLEGE_DOMAIN: ${JSON.stringify(domain)} (expected e.g. college.edu)`);
  }
  return d;
}

// __COLLEGE_DOMAIN_RE__ is the domain escaped for a rules string literal holding a regex
// (Firestore rules strings have no endsWith, so the check is `email.matches('[^@]+@college\\.edu')`).
function renderRules(template, domain) {
  const re = domain.replace(/\./g, '\\\\.');
  return template.split('__COLLEGE_DOMAIN_RE__').join(re).split(PLACEHOLDER).join(domain);
}

// Edition blocks. A template line `// @free begin` ... `// @free end` is kept only for EDITION=free,
// `// @full begin` ... `// @full end` only for EDITION=full; the marker lines never reach the output.
// Unknown or unbalanced markers are build errors. The default edition is free.
const EDITIONS = ['free', 'full'];

function parseEdition(raw) {
  const e = raw === undefined || raw === '' ? 'free' : String(raw).trim();
  if (!EDITIONS.includes(e)) throw new Error(`Invalid EDITION: ${JSON.stringify(raw)} (expected free or full)`);
  return e;
}

function applyEdition(template, edition) {
  const out = [];
  let open = null;
  for (const line of template.split('\n')) {
    const m = line.match(/^\s*\/\/ @(free|full) (begin|end)\s*$/);
    if (!m) {
      if (/^\s*\/\/ @\w+ (begin|end)/.test(line)) throw new Error(`Unknown edition marker: ${line.trim()}`);
      if (open === null || open === edition) out.push(line);
      continue;
    }
    const [, ed, kind] = m;
    if (kind === 'begin') {
      if (open !== null) throw new Error(`Nested @${ed} begin inside @${open}`);
      open = ed;
    } else {
      if (open !== ed) throw new Error(`@${ed} end without a matching begin`);
      open = null;
    }
  }
  if (open !== null) throw new Error(`Unclosed @${open} block`);
  return out.join('\n');
}

function main(argv, env) {
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const domain = validateDomain(arg('--domain') || env.COLLEGE_DOMAIN);
  const root = path.resolve(__dirname, '..');
  const out = path.resolve(arg('--out') || root);
  const edition = parseEdition(arg('--edition') || env.EDITION);
  fs.mkdirSync(out, { recursive: true });
  // Storage rules are full-edition only (Cloud Storage needs a billing account); free writes none.
  const names = edition === 'full' ? ['firestore.rules', 'storage.rules'] : ['firestore.rules'];
  for (const name of names) {
    const tmpl = fs.readFileSync(path.join(root, `${name}.tmpl`), 'utf8');
    fs.writeFileSync(path.join(out, name), renderRules(applyEdition(tmpl, edition), domain));
    console.log(`wrote ${path.join(out, name)} for @${domain} (${edition} edition)`);
  }
}

if (require.main === module) {
  try {
    main(process.argv.slice(2), process.env);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

module.exports = { applyEdition, parseEdition, validateDomain, renderRules };
