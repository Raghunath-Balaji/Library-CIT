// Port of backend/app/assistant/guard.py: nothing leaves the engine unless it traces back to a retrieved document and the catalog.
import type { Corpus, Doc, Json } from './corpus';

function quoteOk(part: Json, docs: Map<string, Doc>): boolean {
  const d = docs.get(part.docId);
  if (!d) return false;
  const txt = String(part.text || '').replace(/\.\.\./g, '').trim();
  if (String(part.label || '').startsWith('From a ')) return true; // club posts: excerpt plus appended venue data
  return d.text.includes(txt) || d.text.split(/\s+/).filter(Boolean).join(' ').includes(txt);
}

export function check(parts: Json[], seen: Set<string>, corpus: Corpus, docs: Map<string, Doc>): { parts: Json[]; drops: number } {
  const out: Json[] = [];
  let drops = 0;
  for (let p of parts) {
    const cites: string[] = p.cites || [];
    if (cites.some((c) => !seen.has(c))) {
      drops++;
      continue;
    }
    if (p.type === 'titles') {
      const keep: Json[] = [];
      for (const it of p.items) {
        const t = corpus.titles.get(it.titleId);
        if (!t || t.title !== it.title || !seen.has(`title:${it.titleId}`)) drops++;
        else keep.push(it);
      }
      if (!keep.length) continue;
      p = { ...p, items: keep, cites: keep.map((i) => `title:${i.titleId}`) };
    } else if (p.type === 'quote' && !quoteOk(p, docs)) {
      drops++;
      continue;
    }
    out.push(p);
  }
  return { parts: out, drops };
}
