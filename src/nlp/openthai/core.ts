// OpenThai2.0-NLP-Core-Lite in Bun: words, sentences, clauses and named entities of Thai text, from the model's
// own ONNX graphs, with the Python runtime's batching and decoding (NLPCore._analyze / HeadsRuntime.analyze_batch).
// Offsets are JavaScript (UTF-16) string offsets. Heavy: ~1.7 ms per line; for background work, never a search path.
import { join } from 'node:path';
import { loadAssets, openThaiDir, type Assets } from './assets.ts';
import { readLines } from './chars.ts';
import { bioEntities, bioViterbi, sentenceStarts, wordWindows } from './decode.ts';
import { f32, i64, loadOrt, SESSION_OPTIONS, type Ort, type OrtSession } from './ort.ts';
import { isDecimal, isLatin, isSpace, u16Offsets, viewCodePoints } from './text.ts';

export type Span = { start: number; end: number; text: string };
export type Entity = Span & { label: string };
export type Analysis = { words: Span[]; sentences: Span[]; clauses: Span[]; entities: Entity[] };
export type Tasks = { sentences?: boolean; ner?: boolean };

const CALL = 64, BATCH_WORDS = 1024, MAX_WORDS = 4096, MAX_SENTENCE_WORDS = 300;
type Line = { doc: number; idx: number[]; f: number[]; gap: Uint8Array };

export class OpenThai {
  private heads = new Map<string, OrtSession>();
  private constructor(readonly assets: Assets, private ort: Ort, private chars: OrtSession, private tower: OrtSession) {}

  static async load(dir = openThaiDir()): Promise<OpenThai> {
    const assets = loadAssets(dir), ort = loadOrt(dir);
    const open = (stem: string) => ort.InferenceSession.create(join(dir, 'assets', `${stem}.int8.onnx`), SESSION_OPTIONS);
    return new OpenThai(assets, ort, await open('chars'), await open('tower'));
  }

  private async head(name: string): Promise<OrtSession> {
    let s = this.heads.get(name);
    if (!s) { s = await this.ort.InferenceSession.create(join(this.assets.dir, 'assets', `${this.assets.manifest.heads[name].graph}.int8.onnx`), SESSION_OPTIONS); this.heads.set(name, s); }
    return s;
  }

  async analyze(texts: string[], tasks: Tasks = {}): Promise<Analysis[]> {
    const out: Analysis[] = texts.map(() => ({ words: [], sentences: [], clauses: [], entities: [] }));
    const todo = texts.map((t, i) => i).filter((i) => texts[i].trim());
    for (let k = 0; k < todo.length; k += CALL) {
      const idx = todo.slice(k, k + CALL), got = await this.call(idx.map((i) => texts[i]), tasks);
      idx.forEach((i, j) => { out[i] = got[j]; });
    }
    return out;
  }

  async words(text: string): Promise<string[]> {
    return (await this.analyze([text]))[0].words.map((w) => w.text);
  }

  private async call(texts: string[], tasks: Tasks): Promise<Analysis[]> {
    const views = texts.map(viewCodePoints), lines: Line[] = [];
    views.forEach((cps, doc) => {
      let start = 0;
      for (let p = 0; p <= cps.length; p++) {
        if (p < cps.length && cps[p] !== 10) continue;
        const idx: number[] = [];
        for (let j = start; j < p; j++) if (!isSpace(cps[j])) idx.push(j);
        if (idx.length) {
          const gap = new Uint8Array(idx.length);
          for (let j = 1; j < idx.length; j++) gap[j] = idx[j] !== idx[j - 1] + 1 ? 1 : 0;
          lines.push({ doc, idx, f: idx.map((j) => cps[j]), gap });
        }
        start = p + 1;
      }
    });
    const st = await readLines(this.ort, this.chars, this.assets, lines.map((l) => l.f), lines.map((l) => l.gap));
    const words = lines.map((l, q) => {
      const n = l.f.length, starts: number[] = [];
      for (let j = 0; j < n; j++) {
        const same = j > 0 && ((isDecimal(l.f[j]) && isDecimal(l.f[j - 1])) || (isLatin(l.f[j]) && isLatin(l.f[j - 1])));
        if (j === 0 || l.gap[j] || (st[q].starts[j] && !same)) starts.push(j);
      }
      return starts;
    });
    const run = tasks.sentences || tasks.ner;
    const perLine = run ? await this.heads_(lines, words, st, tasks) : null;
    return texts.map((text, doc) => this.collect(text, views[doc], doc, lines, words, perLine, tasks));
  }

  private async heads_(lines: Line[], words: number[][], st: Awaited<ReturnType<typeof readLines>>, tasks: Tasks) {
    const H = st.find((s) => s.dim)?.dim ?? this.assets.manifest.state_dim, nb = this.assets.manifest.word_buckets;
    const nerLabels = this.assets.manifest.heads.ner?.labels ?? [];
    const upper = lines.map((_, q) => new Float32Array(words[q].length * 2));
    const ner = lines.map((_, q) => new Float32Array(words[q].length * nerLabels.length));
    const rows = words.flatMap((w, q) => wordWindows(w.length, MAX_WORDS).map((x) => [q, ...x] as [number, number, number, number, number]));
    const order = rows.map((_, i) => i).sort((a, b) => (rows[a][2] - rows[a][1]) - (rows[b][2] - rows[b][1]) || a - b);
    const groups: number[][] = [];
    let cur: number[] = [];
    for (const r of order) {
      if (cur.length && (rows[r][2] - rows[r][1]) * (cur.length + 1) > BATCH_WORDS) { groups.push(cur); cur = []; }
      cur.push(r);
    }
    if (cur.length) groups.push(cur);
    for (const g of groups) {
      const G = g.length, W = Math.max(...g.map((r) => rows[r][2] - rows[r][1]));
      const s = new Float32Array(G * W * H), e = new Float32Array(G * W * H);
      const wsp = new BigInt64Array(G * W), wh = new BigInt64Array(G * W), wlen = new BigInt64Array(G);
      g.forEach((r, i) => {
        const [q, a, b] = rows[r], ws = words[q], line = lines[q], states = st[q].states;
        wlen[i] = BigInt(b - a);
        for (let w = a; w < b; w++) {
          const from = ws[w], to = w + 1 < ws.length ? ws[w + 1] : line.f.length, at = i * W + (w - a);
          s.set(states.subarray(from * H, (from + 1) * H), at * H);
          e.set(states.subarray((to - 1) * H, to * H), at * H);
          wsp[at] = BigInt(line.gap[from]);
          wh[at] = BigInt(1 + (Bun.hash.crc32(new TextEncoder().encode(String.fromCodePoint(...line.f.slice(from, to)))) % (nb - 1)));
        }
      });
      const feed = { s: f32(this.ort, s, [G, W, H]), e: f32(this.ort, e, [G, W, H]), wsp: i64(this.ort, wsp, [G, W]), wh: i64(this.ort, wh, [G, W]), wlen: i64(this.ort, wlen, [G]) } as Record<string, ReturnType<typeof f32>>;
      const tv = await this.tower.run(Object.fromEntries(this.assets.manifest.tower_inputs.map((n) => [n, feed[n]])), tasks.ner ? ['u', 'we'] : ['u']);
      const hin = { ...feed, u: tv.u, we: tv.we };
      const res: Record<string, Float32Array> = {};
      for (const name of [...(tasks.sentences ? ['upper'] : []), ...(tasks.ner ? ['ner'] : [])]) {
        const spec = this.assets.manifest.heads[name];
        const r = await (await this.head(name)).run(Object.fromEntries(spec.inputs.map((x) => [x, hin[x as keyof typeof hin]])));
        res[name] = r[spec.outs[0]].data as Float32Array;
      }
      g.forEach((r, i) => {
        const [q, a, , ka, kb] = rows[r];
        if (res.upper) upper[q].set(res.upper.subarray((i * W + ka - a) * 2, (i * W + kb - a) * 2), ka * 2);
        const L = nerLabels.length;
        if (res.ner) ner[q].set(res.ner.subarray((i * W + ka - a) * L, (i * W + kb - a) * L), ka * L);
      });
    }
    return { upper, ner, nerLabels };
  }

  private collect(text: string, cps: number[], doc: number, lines: Line[], words: number[][], perLine: Awaited<ReturnType<OpenThai['heads_']>> | null, tasks: Tasks): Analysis {
    const u16 = u16Offsets(cps), span = (a: number, b: number): Span => ({ start: u16[a], end: u16[b], text: text.slice(u16[a], u16[b]) });
    const cpSpans: Array<[number, number]> = [], sent: number[] = [], edu: number[] = [], tags: number[] = [];
    lines.forEach((l, q) => {
      if (l.doc !== doc) return;
      const ws = words[q];
      ws.forEach((a, w) => {
        const b = w + 1 < ws.length ? ws[w + 1] : l.f.length;
        cpSpans.push([l.idx[a], l.idx[b - 1] + 1]);
        if (perLine && tasks.sentences) {
          const up = perLine.upper[q];
          sent.push(w === 0 ? Infinity : up[w * 2]);
          edu.push(w === 0 ? Infinity : Math.max(up[w * 2], up[w * 2 + 1]));
        }
      });
      if (perLine && tasks.ner) tags.push(...bioViterbi(perLine.ner[q], ws.length, perLine.nerLabels));
    });
    const out: Analysis = { words: cpSpans.map(([a, b]) => span(a, b)), sentences: [], clauses: [], entities: [] };
    if (tasks.sentences && cpSpans.length) {
      const th = this.assets.manifest.thresholds ?? {};
      const { sents, clauses } = sentenceStarts(Float64Array.from(sent), Float64Array.from(edu), th.sentence ?? -0.75, th.clause ?? 0.25, MAX_SENTENCE_WORDS);
      const pieces = (starts: number[]) => starts.map((a, k) => span(cpSpans[a][0], cpSpans[(k + 1 < starts.length ? starts[k + 1] : cpSpans.length) - 1][1]));
      out.sentences = pieces(sents); out.clauses = pieces(clauses);
    }
    if (tasks.ner && perLine) out.entities = bioEntities(cpSpans, tags, perLine.nerLabels).map(([a, b, label]) => ({ ...span(a, b), label }));
    return out;
  }
}
