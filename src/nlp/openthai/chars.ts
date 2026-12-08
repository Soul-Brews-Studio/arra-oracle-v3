// The character graph: word starts and per-character states of whitespace-free lines (HeadsRuntime._lines with
// its own character graph), batched exactly as the Python runtime batches them, because the int8 network's
// results depend a little on what shares a call.
import type { Assets } from './assets.ts';
import { i64, type Ort, type OrtSession } from './ort.ts';
import { leading, noStart } from './text.ts';

const MAX_ROWS = 512, BATCH_CHARS = 4096, MAX_WINDOW = 10_000, WINDOW_CONTEXT = 500;
const LEN_BUCKET = (n: number) => (n <= 2 ? 0 : n === 3 ? 1 : n === 4 ? 2 : n <= 6 ? 3 : n <= 9 ? 4 : 5);

export function charWindows(n: number): Array<[number, number, number, number]> {
  if (n <= MAX_WINDOW) return [[0, n, 0, n]];
  const out: Array<[number, number, number, number]> = [];
  let keep = 0;
  while (keep < n) {
    const start = Math.max(0, keep - WINDOW_CONTEXT), end = Math.min(n, start + MAX_WINDOW);
    const keepTo = end === n ? n : end - WINDOW_CONTEXT;
    out.push([start, end, keep, keepTo]);
    keep = keepTo;
  }
  return out;
}

export function batches(lengths: number[], budget = BATCH_CHARS): number[][] {
  const order = lengths.map((_, i) => i).sort((a, b) => lengths[a] - lengths[b] || a - b);
  const out: number[][] = [];
  let cur: number[] = [], curMax = 0;
  for (const i of order) {
    let newMax = Math.max(curMax, lengths[i] + 3);
    if (cur.length && (newMax * (cur.length + 1) > budget || cur.length >= MAX_ROWS)) { out.push(cur); cur = []; newMax = lengths[i] + 3; }
    cur.push(i);
    curMax = newMax;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Dictionary bits of one row (Lexicon.bits): per position, a word of each length bucket starts (bits 0-5),
 * ends (6-11), or covers it from inside (12). */
export function lexiconBits(cps: number[], lexicon: Assets['lexicon']): number[] {
  const n = cps.length, bits = new Array<number>(n).fill(0), cover = new Int32Array(n + 1);
  const astral = cps.some((c) => c > 0xffff), str = String.fromCodePoint(...cps);
  const piece = (i: number, len: number) => (astral ? String.fromCodePoint(...cps.slice(i, i + len)) : str.slice(i, i + len));
  for (const [len, words] of [...lexicon].sort((a, b) => a[0] - b[0])) {
    const b = LEN_BUCKET(len);
    for (let i = 0; i + len <= n; i++) {
      if (!words.has(piece(i, len))) continue;
      bits[i] |= 1 << b;
      bits[i + len - 1] |= 1 << (6 + b);
      if (len > 2) { cover[i + 1] += 1; cover[i + len - 1] -= 1; }
    }
  }
  let run = 0;
  for (let i = 0; i < n; i++) { run += cover[i]; if (run > 0) bits[i] |= 1 << 12; }
  return bits;
}

export type LineStates = { starts: Uint8Array; states: Float32Array; dim: number };

/** Per line (code points, no whitespace): which characters start a short word, and the 1024-d state of each. */
export async function readLines(ort: Ort, sess: OrtSession, assets: Assets, lines: number[][], spaces: Uint8Array[]): Promise<LineStates[]> {
  const k = assets.units.indexOf('short'), unnested = assets.unnested.includes(assets.units[k]);
  const rows = lines.flatMap((t, i) => charWindows(t.length).map((w) => [i, ...w] as [number, number, number, number, number]));
  const lengths = rows.map(([, s, e]) => e - s);
  const out: LineStates[] = lines.map((t) => ({ starts: new Uint8Array(t.length), states: new Float32Array(0), dim: 0 }));
  for (const group of batches(lengths)) {
    const width = Math.max(...group.map((r) => lengths[r]));
    if (width === 0) continue;
    const G = group.length, ids = new BigInt64Array(G * width), sp = new BigInt64Array(G * width), bits = new BigInt64Array(G * width);
    group.forEach((r, g) => {
      const [i, s, e] = rows[r], cps = lines[i].slice(s, e), lb = lexiconBits(cps, assets.lexicon);
      for (let j = 0; j < cps.length; j++) {
        ids[g * width + j] = BigInt(assets.ids[cps[j]] ?? 0); sp[g * width + j] = BigInt(spaces[i][s + j]); bits[g * width + j] = BigInt(lb[j]);
      }
    });
    const res = await sess.run({ ids: i64(ort, ids, [G, width]), space: i64(ort, sp, [G, width]), lengths: i64(ort, group.map((r) => lengths[r]), [G]), bits: i64(ort, bits, [G, width]) }, ['lower', 'states']);
    const logits = res.lower.data as Float32Array, U = res.lower.dims[2] ?? 1;
    const states = res.states.data as Float32Array, H = res.states.dims[2];
    group.forEach((r, g) => {
      const [i, s, , a, b] = rows[r], line = lines[i], o = out[i];
      if (o.dim === 0) { o.dim = H; o.states = new Float32Array(line.length * H); }
      for (let j = a; j < b; j++) {
        const at = (g * width + (j - s)) * U;
        let z = unnested ? logits[at + k] : -Infinity;
        if (!unnested) for (let u = 0; u <= k; u++) z = Math.max(z, logits[at + u]);
        const allowed = !noStart(line[j]) && !(j > 0 && leading(line[j - 1]));
        o.starts[j] = (j === 0 || (z >= 0 && allowed)) ? 1 : 0;
        o.states.set(states.subarray((g * width + (j - s)) * H, (g * width + (j - s) + 1) * H), j * H);
      }
    });
  }
  return out;
}
