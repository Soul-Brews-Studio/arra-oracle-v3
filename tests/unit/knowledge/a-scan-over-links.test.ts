// The scan of a folder judges each file by the place it really has. Here that place and the path the caller names have little in common: a link into the vault, a project whose ψ is a
// link to a folder of another name, the notes root's own ψ as such a link, one file under two names, a copy of the notes in a folder of its own, and a note of a space that is not
// private, known by its place in the vault alone.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { headersOf } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, oldNote, own, repoRoot, root, seed, write } from '@tests/_support/move-notes-kit.ts';
import { reindex } from '@tests/_support/space-notes-kit.ts';

// `harbor` is in the name of every file of the private space, `mast` in that of the named one, `boat` in those of the default one.
const vault = path.join(process.env.GHQ_ROOT!, 'github.com/ann/notes'), links = path.join(root, 'links'), away = path.join(root, 'away'), copy = path.join(root, 'copy-of-last-week'), PSI = path.join(repoRoot, 'ψ');
const APP = 'github.com/acme/app/ψ/memory/learnings', LINKED = 'github.com/acme/linked/ψ/memory/learnings';
const put = (file: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `# Note\n\nother words than its row has, for somebody edited ${path.basename(file)}\n`); };
/** A note a tool stored, and its file was edited since: only its path says which file is its. A private one has an id of its own. */
const noteAt = (space: string, id: string, sourceFile: string) => { seed({ id, sourceFile, createdBy: 'oracle_learn', content: `# Note\n\nthe words of ${id}\n` }); own(id, space); };

beforeAll(async () => {
  clear(); write('ψ/memory/learnings/2026-12-01_boat.md', '# Boat\n\neverybody may read it\n');
  oldNote('learning_2026-11-01_old-harbor'); // not moved yet
  fs.symlinkSync('2026-11-01_old-harbor.md', path.join(PSI, 'memory/learnings/zz-harbor-again.md')); // one file, two names
  dbMod.setSetting('vault_repo', 'ann/notes');
  for (const name of ['2026-11-05_vault-harbor.md', '2026-11-06_vault-boat.md', '2026-11-07_vault-mast.md']) put(path.join(vault, APP, name));
  for (const name of ['2026-11-08_linked-harbor.md', '2026-11-09_linked-boat.md', '2026-11-10_linked-mast.md']) put(path.join(away, 'kept/memory/learnings', name));
  put(path.join(copy, 'ψ/memory/learnings/2026-12-02_kept-boat.md')); put(path.join(copy, 'ψ/tenants/relic/learn/acme/ψ/memory/learnings/2026-11-11_kept-harbor.md'));
  fs.mkdirSync(path.join(vault, 'github.com/acme/linked'), { recursive: true }); fs.symlinkSync(path.join(away, 'kept'), path.join(vault, 'github.com/acme/linked/ψ'));
  noteAt('relic', 'one-harbor', `${APP}/2026-11-05_vault-harbor.md`); noteAt('cedar', 'learning_2026-11-07_vault-mast', `${APP}/2026-11-07_vault-mast.md`); noteAt('cedar', 'learning_2026-11-10_linked-mast', `${LINKED}/2026-11-10_linked-mast.md`); noteAt('relic', 'two-harbor', `${LINKED}/2026-11-08_linked-harbor.md`);
  await reindex();
  fs.mkdirSync(links, { recursive: true }); fs.symlinkSync(path.join(vault, APP), path.join(links, 'app'));
});
afterAll(() => dbMod.setSetting('vault_repo', ''));

async function scan(who: string | undefined, sourcePath: string): Promise<string[]> {
  const { status, body } = await call('POST', '/api/indexer/scan', { sourcePath }, who ? headersOf(who) : {});
  expect([status, body.total]).toEqual([200, body.files.length]);
  return body.files.map((file: { path: string }) => path.basename(file.path)).sort();
}
const PLACES: Record<string, { at: string; boat: string; mast?: boolean }> = {
  'the learnings of a project in the vault': { at: path.join(vault, APP), boat: '2026-11-06_vault-boat.md', mast: true },
  'a link to them': { at: path.join(links, 'app'), boat: '2026-11-06_vault-boat.md', mast: true },
  'a project in the vault whose ψ is a link to a folder of another name': { at: path.join(vault, 'github.com/acme/linked'), boat: '2026-11-09_linked-boat.md', mast: true },
  'a copy of the notes, with a repo of its own in the private folder': { at: copy, boat: '2026-12-02_kept-boat.md' },
  'the notes root, where one file has two names': { at: repoRoot, boat: '2026-12-01_boat.md' },
};
/** What is in the scan for the private space, and in nobody else's. */
async function look(at: string, boat: string, mast = false) {
  expect((await scan('relic', at)).some((name) => name.includes('harbor'))).toBe(true);
  for (const who of [undefined, 'default', 'cedar']) {
    const names = await scan(who, at);
    expect([who, names.filter((name) => name.includes('harbor')), names.includes(boat)]).toEqual([who, [], who !== 'cedar' || names.includes(boat)]);
    if (mast) expect([who, names.some((name) => name.includes('mast'))]).toEqual([who, who === 'cedar']);
  }
}
for (const [what, { at, boat, mast }] of Object.entries(PLACES)) test(`a scan of ${what}: each space finds its own notes and no name of another one's`, () => look(at, boat, mast));

test('the ψ of the notes root is a link to a folder of another name, and that folder is scanned', async () => {
  const kept = path.join(away, 'notes');
  fs.renameSync(PSI, kept); fs.symlinkSync(kept, PSI);
  try { await look(kept, '2026-12-01_boat.md'); await look(path.join(kept, 'memory/learnings'), '2026-12-01_boat.md'); } finally { fs.unlinkSync(PSI); fs.renameSync(kept, PSI); }
});
