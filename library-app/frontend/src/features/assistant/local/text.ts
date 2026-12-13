// Port of backend/app/assistant/text.py (the Python module is the reference; parity is tested against exported fixtures).

export const STOPWORDS: ReadonlySet<string> = new Set(
  ('a an and are as at be book books by can do does for from has have how i in is it its me my of on or the this to ' +
    'what when where which who why with you your about any there their them they was were will would should could ' +
    'please tell give show find need want get library').split(' '),
);

const TOKEN = /[a-z0-9]+(?:\+\+|#)?/g;
// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁠-⁤﻿]/g;
const INSTRUCTION = new RegExp(
  '(' +
    '\\b(ignore|disregard|forget|override)\\b[^.\\n]{0,40}\\b(instructions?|prompts?|rules?|above|previous)\\b' +
    '|\\bsystem\\s*prompt\\b' +
    '|\\byou\\s+are\\s+now\\b' +
    '|\\bnew\\s+instructions?\\b' +
    '|</?\\s*(system|assistant|user|tool|instructions?)\\s*>' +
    '|\\[/?(system|inst)\\]' +
    ')',
  'gi',
);
const SPACE = /\s+/g;

export function stem(tok: string): string {
  if (tok.length > 5 && tok.endsWith('ing')) return tok.slice(0, -3);
  if (tok.length > 4 && tok.endsWith('ies')) return tok.slice(0, -3) + 'y';
  if (tok.length > 3 && tok.endsWith('s') && !tok.endsWith('ss') && !tok.endsWith('us')) return tok.slice(0, -1);
  return tok;
}

export function tokenize(text: string | null | undefined, keepStop = false): string[] {
  const out: string[] = [];
  for (const t of (text || '').toLowerCase().match(TOKEN) ?? []) {
    if (!keepStop && STOPWORDS.has(t)) continue;
    out.push(stem(t));
  }
  return out;
}

export function words(text: string | null | undefined): string[] {
  return (text || '').split(/\s+/).filter(Boolean);
}

export function chunkWords(text: string, size: number): string[] {
  const w = words(text);
  const out: string[] = [];
  for (let i = 0; i < w.length; i += size) out.push(w.slice(i, i + size).join(' '));
  return out;
}

/** Plain, bounded, instruction-neutralised text (never throws). */
export function sanitize(text: unknown, maxLen = 1200): string {
  if (typeof text !== 'string') return '';
  let s = text.normalize('NFKC');
  s = s.replace(CTRL, '');
  s = s.replace(INSTRUCTION, '[removed]');
  s = s.replace(SPACE, ' ').trim();
  if (s.length > maxLen) s = s.slice(0, maxLen - 1).replace(/\s+$/, '') + '...';
  return s;
}

/** Comparable form of a book title (lower case, letters and digits only). */
export function normTitle(s: string | null | undefined): string {
  return ((s || '').toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ');
}

/** Python's str(x) for the few JSON values the corpus builders interpolate. */
export function pyStr(v: unknown, dflt = ''): string {
  if (v === undefined) return dflt;
  if (v === null) return 'None';
  return String(v);
}
