// Inference half of backend/app/assistant/classifier.py over the published `assistant` pack (int8 weights, see packbuild.py).
export const BUCKETS = 1 << 15;
const W = /[a-z0-9_]+/g;

let CRC: Uint32Array | null = null;
function crc32(s: string): number {
  if (!CRC) {
    CRC = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < s.length; i++) c = CRC[(c ^ s.charCodeAt(i)) & 0xff] ^ (c >>> 8); // masked text is ASCII
  return (c ^ 0xffffffff) >>> 0;
}

export function features(text: string): Map<number, number> {
  const ws = text.toLowerCase().match(W) ?? [];
  const f = new Map<number, number>();
  const add = (key: string): void => {
    const h = crc32(key) % BUCKETS;
    f.set(h, (f.get(h) ?? 0) + 1);
  };
  ws.forEach((w, i) => {
    add('u:' + w);
    if (i + 1 < ws.length) add('b:' + w + ' ' + ws[i + 1]);
    if (w.length >= 5) {
      const p = `^${w}$`;
      for (let j = 0; j < p.length - 2; j++) add('c:' + p.slice(j, j + 3));
    }
  });
  add('first:' + (ws[0] ?? ''));
  add('n:' + Math.min(ws.length, 12));
  let sq = 0;
  for (const v of f.values()) sq += v * v;
  const norm = 1 / Math.sqrt(sq || 1);
  for (const [k, v] of f) f.set(k, v * norm);
  return f;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64decode(s: string): Uint8Array {
  const lut = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) lut[B64.charCodeAt(i)] = i;
  const clean = s.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let acc = 0;
  let bits = 0;
  let o = 0;
  for (let i = 0; i < clean.length; i++) {
    acc = (acc << 6) | lut[clean.charCodeAt(i)];
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
  }
  return out;
}

export interface AssistantRow {
  model: string;
  intents: string[];
  buckets: number;
  seedHash: string;
  weightsHash: string;
  trainRows: number;
  trainAcc: number;
  ids: string;
  q: string;
  scales: number[];
  bias: number[];
  n: number;
}

export interface IntentModel {
  name: string;
  intents: string[];
  predict(maskedText: string): [string, number][];
  stats: { rows: number; acc: number; weightsHash: string };
}

/** Inverse of packbuild.quantize: bucket id -> k float weights (int8 * per-class scale). */
export function loadIntentModel(row: AssistantRow): IntentModel {
  const k = row.intents.length;
  const idBytes = b64decode(row.ids);
  const q = new Int8Array(b64decode(row.q).buffer);
  const w = new Map<number, number[]>();
  for (let i = 0; i < row.n; i++) {
    const h = idBytes[2 * i] | (idBytes[2 * i + 1] << 8);
    const r = new Array<number>(k);
    for (let c = 0; c < k; c++) r[c] = q[i * k + c] * row.scales[c];
    w.set(h, r);
  }
  return {
    name: row.model,
    intents: row.intents,
    stats: { rows: row.trainRows, acc: row.trainAcc, weightsHash: row.weightsHash },
    predict(text: string): [string, number][] {
      const z = [...row.bias];
      for (const [h, v] of features(text)) {
        const r = w.get(h);
        if (r) for (let c = 0; c < k; c++) z[c] += r[c] * v;
      }
      const m = Math.max(...z);
      const e = z.map((x) => Math.exp(x - m));
      const s = e.reduce((a, b) => a + b, 0);
      return row.intents
        .map((name, c): [string, number] => [name, e[c] / s])
        .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    },
  };
}
