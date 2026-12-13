#!/usr/bin/env node
// Free-edition audit (design 3.5): manifest checks + denylist scan of the shipped sources + config checks.
//   node scripts/free-edition-audit.cjs [--root <dir>]            full audit (what `npm run audit:free` runs)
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


// ---------------------------------------------------------------- denylist scan (F23)
const DENY = [
  /exp\.host/, /brevo/i, /anthropic/i, /claude-(haiku|opus|sonnet)/, /onnxruntime/, /huggingface/i, /firebase\/storage/, /getStorage\(/,
  /firebase_admin\.storage/, /google\.cloud\.storage/, /cloudscheduler/i, /run\.app/, /firebase_functions/, /getExpoPushTokenAsync/,
  /urlopen\(/, /httpx/, /aiplatform/, /openai/i,
];
const SCAN_ROOTS = ['frontend/src', 'frontend/app.config.ts', 'frontend/package.json', 'backend/app', 'backend/scripts', 'backend/main.py',
  'backend/admin_local.py', 'backend/requirements.txt', 'functions', 'firebase.json', 'firestore.rules'];
const SKIP_DIR = new Set(['node_modules', '__pycache__', '__tests__', 'tests', '.git', 'venv', 'lib']);
const SKIP_FILE = /(\.test\.[jt]sx?|\.pyc|\.gz|\.json\.gz|\.png|\.jpg|\.onnx|\.bin)$/;
const ALLOW = /audit:allow\b(?!-file)/;
const ALLOW_FILE = /audit:allow-file/; // a line (or the one above it) carrying `audit:allow <reason>` is an accepted, inert mention

function walk(root, rel, out) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return;
  const st = fs.statSync(abs);
  if (st.isFile()) {
    if (!SKIP_FILE.test(rel)) out.push(rel.split(path.sep).join('/'));
    return;
  }
  for (const name of fs.readdirSync(abs)) {
    if (st.isDirectory() && SKIP_DIR.has(name)) continue;
    walk(root, path.join(rel, name), out);
  }
}

function listFiles(root) {
  const out = [];
  for (const r of SCAN_ROOTS) walk(root, r, out);
  return [...new Set(out)];
}

function parkedPaths(m) {
  return m.features.flatMap((f) => f.files.map((x) => x.replace(/\/+$/, '')));
}

function isParked(file, parked) {
  return parked.some((p) => file === p || file.startsWith(`${p}/`));
}

const GUARD = /is_full\(\)|edition\s*(==|===)\s*['"]full['"]|isFull|EDITION\s*(==|===)\s*['"]full['"]/;

function pyModuleFiles(root, mod, fromFile) {
  // 'app.cms.specs' -> backend/app/cms/specs.py | backend/app/cms/specs/__init__.py ; also backend/<mod> for top-level scripts
  const base = mod.replace(/\./g, '/');
  const out = [];
  for (const b of [path.posix.join('backend', base), path.posix.join(path.posix.dirname(fromFile), base)]) {
    for (const c of [`${b}.py`, `${b}/__init__.py`]) if (fs.existsSync(path.join(root, c))) out.push(c);
  }
  return out;
}

function pyImports(root, file, text) {
  const out = [];
  const lines = text.split('\n');
  const stack = []; // [indent, guarded]
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.match(/^ */)[0].length;
    while (stack.length && stack[stack.length - 1][0] >= indent) stack.pop();
    const parentGuard = stack.some((s) => s[1]);
    const trimmed = line.trim();
    if (/^(if|elif|else|try|with|for|def|class|while)\b.*:\s*$/.test(trimmed)) {
      stack.push([indent, GUARD.test(trimmed)]);
      continue;
    }
    if (parentGuard) continue;
    let m = trimmed.match(/^from\s+(\.*)([\w.]*)\s+import\s+(.+)$/);
    if (m) {
      const [, dots, mod, names] = m;
      if (dots) {
        const dir = path.posix.join(path.posix.dirname(file), ...Array(dots.length - 1).fill('..'));
        const base = path.posix.join(dir, mod.replace(/\./g, '/'));
        for (const c of [`${base}.py`, `${base}/__init__.py`]) if (fs.existsSync(path.join(root, c))) out.push(c);
        for (const n of names.replace(/[()]/g, '').split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
          for (const c of [`${base}/${n}.py`]) if (fs.existsSync(path.join(root, c))) out.push(c);
        }
      } else {
        out.push(...pyModuleFiles(root, mod, file));
        for (const n of names.replace(/[()]/g, '').split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
          out.push(...pyModuleFiles(root, `${mod}.${n}`, file));
        }
      }
      continue;
    }
    m = trimmed.match(/^import\s+([\w.]+)/);
    if (m) out.push(...pyModuleFiles(root, m[1], file));
  }
  return out;
}

function tsImports(root, file, text) {
  const out = [];
  const lines = text.split('\n');
  let guardDepth = 0;
  let depth = 0;
  const guards = [];
  for (const line of lines) {
    for (const ch of line) {
      if (ch === '{') depth += 1;
      if (ch === '}') {
        depth -= 1;
        while (guards.length && guards[guards.length - 1] > depth) guards.pop();
      }
    }
    if (GUARD.test(line) && /\{\s*$/.test(line)) guards.push(depth);
    guardDepth = guards.length;
    if (guardDepth) continue;
    const m = line.match(/(?:from\s+|require\(\s*|^\s*import\s+)['"]([^'"]+)['"]/);
    if (!m) continue; // dynamic import() has no `from`: not statically reachable
    const spec = m[1];
    let base = null;
    if (spec.startsWith('@/')) base = path.posix.join('frontend/src', spec.slice(2));
    else if (spec.startsWith('.')) base = path.posix.join(path.posix.dirname(file), spec);
    if (!base) continue;
    for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}/index.ts`, `${base}/index.tsx`]) {
      const abs = path.join(root, c);
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        out.push(c);
        break;
      }
    }
  }
  return out;
}

function reachable(root, entries) {
  const seen = new Set();
  const queue = entries.filter((e) => fs.existsSync(path.join(root, e)));
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    const next = f.endsWith('.py') ? pyImports(root, f, text) : /\.(ts|tsx|js)$/.test(f) ? tsImports(root, f, text) : [];
    for (const n of next) if (!seen.has(n)) queue.push(n);
  }
  return seen;
}

function scanDenylist(root) {
  const errors = [];
  const m = loadManifest(root);
  const parked = parkedPaths(m);
  const free = reachable(root, ['frontend/App.tsx', 'backend/admin_local.py']);
  for (const file of listFiles(root)) {
    const lines = fs.readFileSync(path.join(root, file), 'utf8').split('\n');
    if (lines.slice(0, 5).some((l) => ALLOW_FILE.test(l))) continue; // whole file reviewed: guarded at its call sites, reason in the marker
    lines.forEach((line, i) => {
      if (ALLOW.test(line) || (i > 0 && ALLOW.test(lines[i - 1]))) return;
      const hit = DENY.find((re) => re.test(line));
      if (!hit) return;
      const where = `${file}:${i + 1}`;
      if (!isParked(file, parked)) errors.push(`${where}: denylisted ${hit} in a file that is not parked in edition-manifest.json`);
      else if (free.has(file)) errors.push(`${where}: denylisted ${hit} in a parked file that the free build imports statically (guard it with the edition check or import it lazily)`);
    });
  }
  return errors;
}

function checkConfig(root) {
  const errors = [];
  const readJson = (rel) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
    } catch (e) {
      errors.push(`${rel}: ${e.message}`);
      return null;
    }
  };
  const fb = readJson('firebase.json');
  if (fb) for (const k of ['functions', 'storage']) if (k in fb) errors.push(`firebase.json: has "${k}" (free edition deploys firestore and hosting only)`);
  const eas = readJson('frontend/eas.json');
  if (eas) {
    for (const [name, prof] of Object.entries(eas.build || {})) {
      const ed = prof.env && prof.env.EXPO_PUBLIC_EDITION;
      if (ed !== 'free') errors.push(`frontend/eas.json: build profile ${name} must set EXPO_PUBLIC_EDITION to "free" (got ${JSON.stringify(ed)})`);
    }
  }
  for (const rel of ['frontend/.env.example', 'backend/.env.example', '.env.example']) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) continue;
    const lines = fs.readFileSync(p, 'utf8').split('\n');
    lines.forEach((l, i) => {
      const m = l.match(/^\s*(EXPO_PUBLIC_EDITION|EDITION)\s*=\s*(\S*)/);
      if (m && m[2] !== 'free') errors.push(`${rel}:${i + 1}: ${m[1]} must default to free`);
    });
  }
  return errors;
}

function audit(root) {
  const errors = checkManifest(root);
  if (errors.length && errors[0].startsWith('edition-manifest.json:') && /Unexpected|ENOENT/.test(errors[0])) return errors;
  return [...errors, ...scanDenylist(root), ...checkConfig(root)];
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
  const manifestOnly = argv.includes('--manifest-only');
  const errors = manifestOnly ? checkManifest(root) : audit(root);
  if (errors.length) {
    for (const e of errors) console.error(e);
    return 1;
  }
  console.log(`${manifestOnly ? 'manifest ok' : 'free-edition audit ok'}: ${manifestIds(loadManifest(root)).length} features`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { audit, scanDenylist, checkConfig, reachable, checkManifest, manifestIds, futureIds, renderFuture, writeFuture };
