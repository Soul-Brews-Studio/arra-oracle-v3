// The vault scanner walks every ψ vault under its roots, counts markdown per area, counts clones and links that leave the
// vault without walking them, skips node_modules and .git, survives a symlink that points back up, reaches a vault once from two roots, and joins the
// index's counts (all documents, and those from a clone) per project.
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
put(`${one}/learn/other/app/origin/README.md`);
put(`${one}/writing/node_modules/pkg/README.md`);
put(`${one}/writing/notes.txt`, 'not markdown');
put('github.com/acme/two-oracle/ψ/writing/w.md');
fs.symlinkSync(path.join(root, one), path.join(root, one, 'memory', 'loop'));
// a link OUT of the vault (to another repo): counted as a link, never walked
fs.symlinkSync(path.join(root, 'github.com/acme/two-oracle'), path.join(root, one, 'writing', 'outside'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const index = new Map([
  ['github.com/acme/one-oracle', { total: 172, noise: 150 }],
  ['github.com/acme/gone-oracle', { total: 9, noise: 0 }],
]);

test('per vault: areas, clones counted not walked, node_modules skipped, the symlink loop walked once, index joined', () => {
  const scan = scanVaults([root], index);
  expect(scan.vaults.map((v) => v.project)).toEqual(['github.com/acme/one-oracle', 'github.com/acme/two-oracle']);
  const v = scan.vaults[0];
  expect(v.files).toBe(4);
  expect(v.clones).toBe(2);
  expect(v.links).toBe(1);
  expect(Object.fromEntries(v.areas.map((a) => [a.area, a.files]))).toEqual({ 'memory/learnings': 2, 'memory/retrospectives': 1, learn: 1 });
  expect([v.indexed, v.noiseIndexed]).toEqual([172, 150]);
  expect(scan.indexOnly).toEqual([{ project: 'github.com/acme/gone-oracle', indexed: 9, noiseIndexed: 0 }]);
  expect(scan.totals).toMatchObject({ vaults: 2, files: 5, clones: 2, links: 1, indexed: 172, noiseIndexed: 150 });
});

test('a vault reached from two roots is counted once; the server variant gives the same answer', async () => {
  const twice = scanVaults([root, root], index);
  expect(twice.totals.vaults).toBe(2);
  const b = await scanVaultsAsync([root], index);
  expect(b.vaults.map((v) => [v.project, v.files, v.clones])).toEqual(twice.vaults.map((v) => [v.project, v.files, v.clones]));
});
