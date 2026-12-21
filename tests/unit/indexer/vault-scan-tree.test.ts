// The vault scanner walks every ψ vault under a root, counts markdown per area, marks clone noise, skips node_modules and
// .git, survives a symlink that points back up, and joins the documents already indexed per project.
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { scanVaults, scanVaultsAsync } from '@/indexer/vault-scan.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-vault-scan-'));
const put = (rel: string, text = '# note\n\nbody\n') => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const one = 'github.com/acme/one-oracle/ψ';
put(`${one}/memory/learnings/a.md`);
put(`${one}/memory/learnings/b.md`);
put(`${one}/memory/retrospectives/2026-12/01/r.md`);
put(`${one}/learn/other/lib/2026-12-01/1200_ARCH.md`);
put(`${one}/learn/other/lib/origin/README.md`);
put(`${one}/learn/other/lib/origin/docs/guide.md`);
put(`${one}/learn/other/lib/origin/node_modules/pkg/README.md`);
put(`${one}/writing/notes.txt`, 'not markdown');
put('github.com/acme/two-oracle/ψ/writing/w.md');
fs.symlinkSync(path.join(root, one), path.join(root, one, 'learn', 'other', 'lib', 'origin', 'loop'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

test('per vault: areas, clone noise, node_modules skipped, a symlink loop walked once', () => {
  const scan = scanVaults(root, new Map([['github.com/acme/one-oracle', 172]]));
  expect(scan.vaults.map((v) => v.project)).toEqual(['github.com/acme/one-oracle', 'github.com/acme/two-oracle']);
  const v = scan.vaults[0];
  expect(v.files).toBe(6);
  expect(v.noiseFiles).toBe(2);
  expect(Object.fromEntries(v.areas.map((a) => [a.area, a.files]))).toEqual({ 'memory/learnings': 2, 'learn/origin': 2, 'memory/retrospectives': 1, learn: 1 });
  expect(v.areas.find((a) => a.area === 'learn/origin')?.noise).toBe(true);
  expect(v.indexed).toBe(172);
  expect(v.truncated).toBe(false);
  expect(scan.totals).toMatchObject({ vaults: 2, files: 7, noiseFiles: 2, indexed: 172 });
});

test('the server variant gives the same answer', async () => {
  const a = scanVaults(root), b = await scanVaultsAsync(root);
  expect(b.vaults.map((v) => [v.project, v.files, v.noiseFiles])).toEqual(a.vaults.map((v) => [v.project, v.files, v.noiseFiles]));
});
