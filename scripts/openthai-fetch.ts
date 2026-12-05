#!/usr/bin/env bun
// Install OpenThai2.0-NLP-Core-Lite (iApp Technology; code Apache-2.0, model CC BY-SA 4.0) for arra's optional
// Thai NLP: the model's assets from its PyPI wheel, and onnxruntime-node beside them. Nothing goes into arra's
// own node_modules (onnxruntime-node is ~300 MB). Usage:
//   bun scripts/openthai-fetch.ts [--dir <path>] [--version 0.2.2]
// Default dir: $ORACLE_OPENTHAI_DIR or ~/.arra/openthai. Then set ORACLE_THAI_NER=1 and/or ORACLE_THAI_CHUNKS=1.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openThaiDir } from '../src/nlp/openthai/assets.ts';
import { readZip } from '../src/nlp/openthai/zip.ts';

const PACKAGE = 'OpenThai2.0-NLP-Core-Lite', PREFIX = 'openthai_nlp_core_lite/assets/';
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const dir = arg('--dir') ?? openThaiDir(), version = arg('--version');

const meta = await (await fetch(`https://pypi.org/pypi/${PACKAGE}/${version ? `${version}/` : ''}json`)).json() as {
  info: { version: string }; urls: Array<{ filename: string; url: string; digests: { sha256: string } }>;
};
const wheel = meta.urls.find((u) => u.filename.endsWith('.whl'));
if (!wheel) throw new Error(`${PACKAGE} ${meta.info.version}: no wheel on PyPI`);
console.log(`${PACKAGE} ${meta.info.version}: ${wheel.filename}`);
const bytes = new Uint8Array(await (await fetch(wheel.url)).arrayBuffer());
const got = createHash('sha256').update(bytes).digest('hex');
if (got !== wheel.digests.sha256) throw new Error(`wheel sha256 ${got} differs from PyPI's ${wheel.digests.sha256}`);

let files = 0;
for (const entry of readZip(bytes)) {
  const licence = /\.dist-info\/(licenses\/)?(LICENSES\/.*|NOTICE)$/.exec(entry.name);
  const rel = entry.name.startsWith(PREFIX) ? join('assets', entry.name.slice(PREFIX.length)) : licence ? join('licenses', licence[2]) : null;
  if (!rel || entry.name.endsWith('/')) continue;
  const out = join(dir, rel);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, entry.read());
  files++;
}
const manifest = JSON.parse(await Bun.file(join(dir, 'assets', 'manifest.json')).text()) as { files: Record<string, { sha256: string }> };
for (const [name, f] of Object.entries(manifest.files)) {
  const h = createHash('sha256').update(new Uint8Array(await Bun.file(join(dir, 'assets', name)).arrayBuffer())).digest('hex');
  if (h !== f.sha256) throw new Error(`${name}: sha256 ${h.slice(0, 12)} differs from the manifest's ${f.sha256.slice(0, 12)}`);
}
console.log(`${files} files -> ${dir} (every model file matches its manifest sha256)`);

if (!(await Bun.file(join(dir, 'package.json')).exists())) writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'arra-openthai', private: true }, null, 2));
const add = Bun.spawnSync(['bun', 'add', 'onnxruntime-node@^1.22'], { cwd: dir, stdout: 'inherit', stderr: 'inherit' });
if (add.exitCode !== 0) throw new Error('bun add onnxruntime-node failed');
console.log(`ready: ORACLE_OPENTHAI_DIR=${dir}`);
