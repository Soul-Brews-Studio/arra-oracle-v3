// A throwaway plugin folder the gate can be pointed at: a good one by default, a broken one after `edit`.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Check } from '../../../scripts/plugin-split-gate-checks.ts';

export const MANIFEST = {
  name: 'sample', version: '0.1.0', entry: './index.ts', description: 'A sample plugin for the gate tests.',
  pages: [{ path: '/map?view=sample', mjs: 'sample.mjs' }],
  menu: [{ section: 'workspace', label: 'Sample', path: '/map?view=sample' }],
  mcpTools: [{ name: 'oracle_sample', handler: 'sampleTool', description: 'A sample tool for the gate tests.', inputSchema: { type: 'object', properties: {} } }],
  apiRoutes: [
    { path: '/api/sample', methods: ['GET'], handler: 'list' },
    { path: '/api/sample/:id', methods: ['GET', 'POST'], handler: 'item' },
  ],
};
const INDEX = 'export const list = () => ({}); export const item = () => ({}); export const sampleTool = () => ({});\n';
const TEST = "import { test } from 'bun:test'; test('x', () => {});\n";

const made: string[] = [];
process.on('exit', () => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

/** files: path -> text (a function gets the default text); `manifest` merges over MANIFEST (undefined removes a key). */
export function plugin(opts: { manifest?: Record<string, unknown>; files?: Record<string, string>; noTests?: boolean } = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'plugin-split-gate-'));
  made.push(dir);
  const manifest: Record<string, unknown> = { ...MANIFEST, ...opts.manifest };
  for (const k of Object.keys(manifest)) if (manifest[k] === undefined) delete manifest[k];
  const files: Record<string, string> = { 'plugin.json': JSON.stringify(manifest), 'index.ts': INDEX, 'sample.mjs': 'export default {};\n' };
  if (!opts.noTests) for (const n of ['hygiene', 'manifest', 'contract']) files[`tests/${n}.test.ts`] = TEST;
  for (const [f, text] of Object.entries(opts.files ?? {})) files[f] = text;
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
  return dir;
}

export const find = (checks: Check[], name: string): Check => checks.find((c) => c.name === name)!;
export const lines = (n: number) => Array.from({ length: n }, (_, i) => `// line ${i}`).join('\n') + '\n';
