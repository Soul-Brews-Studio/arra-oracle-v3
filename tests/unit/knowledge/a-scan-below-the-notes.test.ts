// POST /api/indexer/scan lists the files below a folder the caller names. A file is judged by the place it really has: the same folder reached from
// further down, over a link or in another spelling shows no name of another space's file, and the space itself finds its own.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { headersOf } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, oldNote, oldTrace, own, repoRoot, root, seed, write } from '@tests/_support/move-notes-kit.ts';
import { reindex } from '@tests/_support/space-notes-kit.ts';

// `harbor` is in the name of every file of the private space, `boat` in those of the default one.
const vault = path.join(process.env.GHQ_ROOT!, 'github.com/ann/notes'), links = path.join(root, 'links'), PSI = path.join(repoRoot, 'ψ');
const VAULT_NOTE = 'github.com/acme/app/ψ/memory/learnings/2026-11-05_vault-harbor.md';
beforeAll(async () => {
  clear();
  oldNote('learning_2026-11-01_old-harbor'); // from before the spaces had folders, and not moved yet
  oldTrace('t', 'relic', ['ψ/memory/learnings/2026-11-02_trace-harbor.md'], { writes: 'ψ/memory/learnings/2026-11-02_trace-harbor.md' });
  write('ψ/tenants/relic/memory/learnings/by-hand-harbor.md', '# By hand\n\nno head says whose it is\n');
  write('ψ/tenants/relic/learn/acme/ψ/memory/learnings/deep-harbor.md', '# Deep\n\na repo of its own in its folder\n');
  write('ψ/memory/learnings/2026-12-01_boat.md', '# Boat\n\neverybody may read it\n');
  dbMod.setSetting('vault_repo', 'ann/notes');
  for (const name of [VAULT_NOTE, 'github.com/acme/app/ψ/memory/learnings/2026-11-06_vault-boat.md']) { fs.mkdirSync(path.dirname(path.join(vault, name)), { recursive: true }); fs.writeFileSync(path.join(vault, name), `# Note\n\nthe words of ${path.basename(name)}\n`); }
  seed({ id: 'learning_2026-11-05_vault-harbor', sourceFile: VAULT_NOTE, createdBy: 'oracle_learn', content: `# Note\n\nthe words of ${path.basename(VAULT_NOTE)}\n` }); own('learning_2026-11-05_vault-harbor');
  await reindex();
  fs.mkdirSync(links, { recursive: true });
  for (const [name, to] of [['notes', repoRoot], ['found', path.join(PSI, 'memory/learnings')], ['hers', path.join(PSI, 'tenants/relic')]] as const) fs.symlinkSync(to, path.join(links, name));
});
afterAll(() => dbMod.setSetting('vault_repo', ''));

const PLACES: Record<string, string | undefined> = {
  'no folder named': undefined, 'the notes root': repoRoot, 'its ψ': PSI, 'ψ/memory': `${PSI}/memory`, 'ψ/memory/': `${PSI}/memory/`, 'ψ/memory/learnings': `${PSI}/memory/learnings`,
  'ψ/tenants': `${PSI}/tenants`, 'the folder of the private space': `${PSI}/tenants/relic`, 'the learnings in it': `${PSI}/tenants/relic/memory/learnings`, 'a repo in it': `${PSI}/tenants/relic/learn/acme`,
  'a link to the notes root': `${links}/notes`, 'ψ/memory over that link': `${links}/notes/ψ/memory`, 'a link to the learnings': `${links}/found`, 'a link to the private folder': `${links}/hers`,
  'the vault': vault, 'a project of the vault': `${vault}/github.com/acme/app`, 'the learnings of that project': `${vault}/github.com/acme/app/ψ/memory/learnings`,
  ...(fs.existsSync(path.join(repoRoot, 'Ψ/memory')) ? { 'Ψ/memory in capitals': `${repoRoot}/Ψ/memory`, 'ψ/MEMORY/Learnings': `${PSI}/MEMORY/Learnings` } : {}),
};
/** The names a scan of this folder gives, and how many it says there are. */
async function scan(who: string | undefined, sourcePath?: string): Promise<{ names: string[]; total: number }> {
  const { status, body } = await call('POST', '/api/indexer/scan', sourcePath === undefined ? {} : { sourcePath }, who ? headersOf(who) : {});
  expect(status).toBe(200);
  return { names: body.files.map((file: { path: string }) => path.basename(file.path)).sort(), total: body.total };
}
const PRIVATE = /harbor/, hers = /ψ\/tenants|private/;

for (const [place, at] of Object.entries(PLACES)) test(`a scan of ${place}: nobody else is told a name of the private space, it finds its own`, async () => {
  const mine = await scan('relic', at);
  expect(mine.names.some((name) => PRIVATE.test(name))).toBe(true);
  for (const who of [undefined, 'default', 'cedar']) {
    const { names, total } = await scan(who, at);
    expect([who, names.filter((name) => PRIVATE.test(name)), total]).toEqual([who, [], names.length]);
    expect([who, names.some((name) => name.includes('boat'))]).toEqual([who, !/tenants\/relic/.test(at ?? '') && !hers.test(place) && !place.includes('in it')]); // his own are listed
  }
});
