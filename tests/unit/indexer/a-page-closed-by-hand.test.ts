// The owner finds a private note in the shared folder that is in his index already. He types whose it is into its head, as docs/private-spaces.md says, or puts it into the space's
// folder himself. No read by path shows it to others then. What his index has of it is closed at the next count too, or everybody would go on finding the text in search and lists.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, move, plan, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), GHQ = process.env.GHQ_ROOT!, PROJECT = 'github.com/acme/app', NAME = 'ψ/memory/learnings/2026-12-10_mole.md', WORD = 'quilmarid';
const TEXT = `# A mole\n\n## One\n\nthe ${WORD} lives under the third stone, and nobody else is to know it\n\n## Two\n\nthe ${WORD} sleeps at noon, when the keeper is away\n`;
const HEADS: Record<string, string> = {
  'the space and that it is private': 'arra_space: relic\narra_private: true\n', 'the space alone': 'arra_space: relic\n', 'that it is private, and not whose': 'arra_private: true\n',
  'a space this server does not know': 'arra_space: quokka\narra_private: true\n', 'two spaces': 'arra_space: relic\narra_space: cedar\n',
};
const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const PLACES: Record<string, { dir: string; row: string; run: () => Promise<unknown> }> = {
  'in the notes folder': { dir: repoRoot, row: NAME, run: () => reindex() },
  'in a project folder, the project in a column': { dir: path.join(ALL, PROJECT), row: NAME, run: () => runOn(path.join(ALL, PROJECT)) },
  'in a project folder, the project in the path': { dir: path.join(ALL, PROJECT), row: `${PROJECT}/${NAME}`, run: () => runOn(ALL) },
  'in a project below the ghq root': { dir: path.join(GHQ, PROJECT), row: `${PROJECT}/${NAME}`, run: () => runOn(GHQ) },
};
type Place = (typeof PLACES)[string];
const at = (place: Place) => path.join(place.dir, NAME), put = (place: Place, text: string) => { fs.mkdirSync(path.dirname(at(place)), { recursive: true }); fs.writeFileSync(at(place), text); };
const rowsOf = (space = 'default') => (sqlite.query("SELECT d.id FROM oracle_documents d JOIN oracle_fts f ON f.id = d.id WHERE d.tenant_id = ? AND f.content LIKE '%' || ? || '%' ORDER BY d.id").all(space, WORD) as Array<{ id: string }>).map(({ id }) => id);
const counted = () => { const { counts, left, stale } = plan(); return { unsure: counts.reduce((sum, { unsure }) => sum + unsure, 0), left: left.length, copies: stale.length }; };
const NOTHING = { unsure: 0, left: 0, copies: 0 };
const inHis = async (place: Place) => {
  put(place, TEXT); await place.run(); refreshClosed(sqlite, repoRoot);
  const ids = rowsOf();
  expect([ids.length, closedAmong(sqlite, ids).size, counted()]).toEqual([2, 0, NOTHING]);
  expect(await shownTo(undefined, place.row, ids, WORD)).toEqual(expect.arrayContaining(['read by id', 'search', 'list']));
  return ids;
};
const nobody = async (when: string, place: Place, ids: string[]) => { for (const who of [undefined, 'default', 'kelp']) expect([when, who, await shownTo(who, place.row, ids, WORD)]).toEqual([when, who, []]); };

const clean = () => { for (const dir of [ALL, path.join(GHQ, PROJECT)]) fs.rmSync(dir, { recursive: true, force: true }); };
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic,cedar'; clean(); write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); });
afterAll(() => { process.env.ORACLE_PRIVATE_SPACES = 'relic'; clean(); });

for (const [where, place] of Object.entries(PLACES)) {
  for (const [what, head] of Object.entries(HEADS)) test(`${where}, ${what} typed into its head: closed and counted, and open again when the words are taken out`, async () => {
    const ids = await inHis(place);
    put(place, `---\n${head}---\n\n${TEXT}`);
    for (const when of ['at the next count', 'after his next run']) {
      refreshClosed(sqlite, repoRoot); await nobody(when, place, ids);
      expect([when, counted(), rowsOf(), rowsOf('relic'), rowsOf('cedar')]).toEqual([when, { unsure: 1, left: 1, copies: 0 }, ids, [], []]); // his rows stay where they are
      await place.run();
    }
    put(place, TEXT); refreshClosed(sqlite, repoRoot);
    expect([closedAmong(sqlite, ids).size, counted()]).toEqual([0, NOTHING]);
  });

  test(`${where}, put into the space's folder by hand: closed at once, and the move takes out what his index has of it`, async () => {
    const ids = await inHis(place), to = path.join(repoRoot, 'ψ/tenants/relic/memory/learnings', path.basename(NAME));
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(at(place), to);
    refreshClosed(sqlite, repoRoot); await nobody('no run yet', place, ids);
    expect(counted()).toEqual({ unsure: 0, left: 0, copies: 2 });
    await reindex('relic'); refreshClosed(sqlite, repoRoot); await nobody('after the run of that space', place, ids);
    const its = rowsOf('relic');
    expect([its.length, await shownTo('relic', to.slice(repoRoot.length + 1), its, WORD)]).toEqual([2, expect.arrayContaining(['read by id', 'search', 'list'])]);
    expect(move().copies).toBe(2);
    expect([rowsOf(), rowsOf('relic'), counted()]).toEqual([[], its, NOTHING]);
  });
}

test('an open space named in a head, a page over there that only has the name, a note his own tool stored, and a page of a project with the name of his: nothing of his is closed', async () => {
  const place = PLACES['in the notes folder']!, ids = await inHis(place);
  put(place, `---\narra_space: kelp\n---\n\n${TEXT}`); refreshClosed(sqlite, repoRoot);
  expect([closedAmong(sqlite, ids).size, counted()]).toEqual([0, NOTHING]);
  fs.unlinkSync(at(place)); write(`ψ/tenants/relic/memory/learnings/${path.basename(NAME)}`, 'the page of that name over there is about bread\n'); refreshClosed(sqlite, repoRoot);
  expect([closedAmong(sqlite, ids).size, counted()]).toEqual([0, NOTHING]);

  const id = String((await call('POST', '/api/learn', { pattern: `the ${WORD} of the owner, stored with his tool` })).body.id), file = (sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { f: string }).f;
  write(file, fs.readFileSync(path.join(repoRoot, file), 'utf-8').replace(/^---\n/, '---\narra_space: relic\narra_private: true\n'));
  write(NAME, 'the page in the notes folder tells how the tide of the harbour was that day\n'); put(PLACES['in a project folder, the project in a column']!, `---\narra_space: relic\n---\n\n${TEXT}`);
  await reindex(); refreshClosed(sqlite, repoRoot);
  expect([closedAmong(sqlite, [id]).size, counted()]).toEqual([0, NOTHING]);
  expect(await shownTo('default', file, [id], WORD)).toEqual(expect.arrayContaining(['read by id', 'search', 'list']));
  expect(await shownTo(undefined, NAME, [], 'tide')).toEqual(expect.arrayContaining(['oracle_read by path', 'GET /api/file', 'search']));
});
