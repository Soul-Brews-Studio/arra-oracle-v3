// The model folder: OpenThai2.0-NLP-Core-Lite's assets (CC BY-SA 4.0, iApp Technology) and onnxruntime-node,
// installed together by `bun scripts/openthai-fetch.ts` (never an arra dependency: onnxruntime-node is ~300 MB).
//   <dir>/assets/manifest.json, *.int8.onnx, wordseg/{manifest.json,lexicon.txt.gz,charclass.npz}
//   <dir>/node_modules/onnxruntime-node
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { readNpz } from './zip.ts';

export type HeadSpec = { graph: string; inputs: string[]; outs: string[]; kind: string; labels?: string[]; outputs?: string[] };
export type Manifest = {
  word_buckets: number; state_dim: number; tower_inputs: string[]; tower_outputs: string[];
  heads: Record<string, HeadSpec>; thresholds?: { sentence?: number; clause?: number };
  files: Record<string, { sha256: string; bytes: number }>;
};
type WordsegManifest = { units: string[]; unnested_units?: string[]; default_unit?: string; vocab: string[]; max_word_len?: number; lexicon: string; charclass: string };

export const N_CLASSES = 13;

export function openThaiDir(env: Record<string, string | undefined> = process.env): string {
  return env.ORACLE_OPENTHAI_DIR?.trim() || join(homedir(), '.arra', 'openthai');
}

export function openThaiInstalled(dir = openThaiDir()): boolean {
  return existsSync(join(dir, 'assets', 'manifest.json')) && existsSync(join(dir, 'node_modules', 'onnxruntime-node'));
}

export type Assets = {
  dir: string; manifest: Manifest; units: string[]; unnested: string[];
  /** character class id per code point (0..0x10FFFF), as the character graph reads it */
  ids: Uint16Array;
  /** dictionary words (2..max_len code points, no whitespace), one set per length */
  lexicon: Map<number, Set<string>>;
};

export function loadAssets(dir = openThaiDir()): Assets {
  const a = join(dir, 'assets');
  const manifest = JSON.parse(readFileSync(join(a, 'manifest.json'), 'utf8')) as Manifest;
  const ws = JSON.parse(readFileSync(join(a, 'wordseg', 'manifest.json'), 'utf8')) as WordsegManifest;
  const classes = readNpz(new Uint8Array(readFileSync(join(a, 'wordseg', ws.charclass)))).classes.data as Uint8Array;
  const ids = new Uint16Array(classes.length);
  ids.set(classes);
  ws.vocab.forEach((ch, i) => { ids[ch.codePointAt(0)!] = N_CLASSES + i; });
  const maxLen = ws.max_word_len ?? 16;
  const lexicon = new Map<number, Set<string>>();
  const words = gunzipSync(readFileSync(join(a, 'wordseg', ws.lexicon))).toString('utf8').split('\n');
  for (const w of words) {
    const n = [...w].length;
    if (n < 2 || n > maxLen || /[\s\x1c-\x1f\x85]/u.test(w)) continue;
    (lexicon.get(n) ?? lexicon.set(n, new Set()).get(n)!).add(w);
  }
  const units = ws.units;
  return { dir, manifest, units, unnested: (ws.unnested_units ?? []).filter((u) => units.includes(u)), ids, lexicon };
}
