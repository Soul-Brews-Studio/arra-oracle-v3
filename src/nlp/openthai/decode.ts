// Decoding rules of OpenThai2.0-NLP-Core-Lite on the networks' outputs (ported from _runtime.py).

/** Label ids of the most probable valid IOB2 sequence of one line: an I-X only after B-X or I-X, never first. */
export function bioViterbi(logits: Float32Array, W: number, labels: string[]): number[] {
  const n = labels.length;
  if (W === 0) return [];
  const typ = labels.map((t) => (t.includes('-') ? t.split('-', 2)[1] : null));
  const isI = labels.map((t) => t.startsWith('I-'));
  const lp = new Float64Array(W * n);
  for (let t = 0; t < W; t++) {
    let m = -Infinity;
    for (let j = 0; j < n; j++) m = Math.max(m, logits[t * n + j]);
    let s = 0;
    for (let j = 0; j < n; j++) s += Math.exp(logits[t * n + j] - m);
    const lse = m + Math.log(s);
    for (let j = 0; j < n; j++) lp[t * n + j] = logits[t * n + j] - lse;
  }
  const ok = (a: number, b: number) => !isI[b] || typ[a] === typ[b];
  let score = Array.from({ length: n }, (_, j) => (isI[j] ? -1e9 : 0) + lp[j]);
  const back: Int32Array[] = [new Int32Array(n)];
  for (let t = 1; t < W; t++) {
    const bk = new Int32Array(n), next = new Array<number>(n);
    for (let b = 0; b < n; b++) {
      let best = -Infinity, arg = 0;
      for (let a = 0; a < n; a++) {
        const c = score[a] + (ok(a, b) ? 0 : -1e9);
        if (c > best) { best = c; arg = a; }
      }
      bk[b] = arg; next[b] = best + lp[t * n + b];
    }
    back.push(bk); score = next;
  }
  let last = 0;
  for (let j = 1; j < n; j++) if (score[j] > score[last]) last = j;
  const path = [last];
  for (let t = W - 1; t > 0; t--) path.push(back[t][path[path.length - 1]]);
  return path.reverse();
}

/** Entities [start, end, type] from per-word BIO tags over word spans (HeadsRuntime.entities). */
export function bioEntities(spans: Array<[number, number]>, tags: number[], labels: string[]): Array<[number, number, string]> {
  const out: Array<[number, number, string]> = [];
  let cur: [number, number, string] | null = null;
  spans.forEach(([a, b], i) => {
    const t = labels[tags[i]];
    if (t === 'O') { if (cur) out.push(cur); cur = null; return; }
    if (t.startsWith('B-') || !cur || cur[2] !== t.slice(2)) { if (cur) out.push(cur); cur = [a, b, t.slice(2)]; return; }
    cur[1] = b;
  });
  if (cur) out.push(cur);
  return out;
}

/** Word windows the tower reads for a line of n words (a quarter of each window is context either side). */
export function wordWindows(n: number, size: number): Array<[number, number, number, number]> {
  if (n <= size) return [[0, n, 0, n]];
  const ctx = Math.floor(size / 4), out: Array<[number, number, number, number]> = [];
  let keep = 0;
  while (keep < n) {
    const start = Math.max(0, keep - ctx), end = Math.min(n, start + size), keepTo = end === n ? n : end - ctx;
    out.push([start, end, keep, keepTo]);
    keep = keepTo;
  }
  return out;
}

/** Sentence and clause starts (word indexes): NLPCore._starts with _cap (no sentence over maxWords words). */
export function sentenceStarts(sent: Float64Array, edu: Float64Array, sentLogit: number, eduLogit: number, maxWords: number): { sents: number[]; clauses: number[] } {
  const n = sent.length;
  if (n === 0) return { sents: [], clauses: [] };
  const raw = [0];
  for (let i = 1; i < n; i++) if (sent[i] >= sentLogit) raw.push(i);
  const sents: number[] = [];
  raw.forEach((a, k) => {
    const b = k + 1 < raw.length ? raw[k + 1] : n, stack: Array<[number, number]> = [[a, b]], pieces: number[] = [];
    while (stack.length) {
      const [x, y] = stack.pop()!;
      if (y - x <= maxWords) { pieces.push(x); continue; }
      const lo = x + Math.max(1, Math.floor((y - x) / 4)), hi = y - Math.max(1, Math.floor((y - x) / 4));
      let q = lo;
      for (let i = lo; i < hi; i++) if (edu[i] > edu[q]) q = i;
      stack.push([q, y], [x, q]);
    }
    sents.push(...pieces.sort((p, q) => p - q));
  });
  const clauses = new Set(sents);
  for (let i = 1; i < n; i++) if (edu[i] >= eduLogit) clauses.add(i);
  return { sents, clauses: [...clauses].sort((p, q) => p - q) };
}
