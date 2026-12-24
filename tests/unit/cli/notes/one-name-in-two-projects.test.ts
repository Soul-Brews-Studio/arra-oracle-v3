// Nearly every project has a `ψ/memory/resonance/oracle.md`, and the notes folder may have one too. The rows of these pages say the same name, and what is known of one of the files
// says nothing about the others: neither words of a private note in it, nor whose index had it first.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, move, readIn, repoRoot, root, runWithTenant, write } from '@tests/_support/move-notes-kit.ts';
import { learnBefore, oldRun, reindex } from '@tests/_support/space-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PAGE = 'ψ/memory/resonance/oracle.md', TWO = 'github.com/acme/two', THREE = 'github.com/acme/three';
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells how the tide of ${what} day ${i} was, and the keeper of the ${what} wrote it down with care.`);
const NOTE = lines('harbour', 5), page = (...parts: string[][]) => `# Oracle\n\n${parts.map((part, i) => `### Part ${i}\n\n${part.join('\n')}`).join('\n\n')}\n`;
const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const without = async (run: () => Promise<unknown>) => { const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES; try { await run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; } };
const put = (project: string, text: string) => { const file = path.join(ALL, project, PAGE); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
/** A run of one project alone, as the vault ingest names its files: in the folder of the project, or in the one all projects lie in. */
const RUNS: Record<string, (project: string) => Promise<unknown>> = {
  'the row has the project in a column': (project) => runOn(path.join(ALL, project)),
  'the row has the project in the path': async (project) => {
    const others = [TWO, THREE].filter((one) => one !== project && fs.existsSync(path.join(ALL, one))), aside = (one: string) => path.join(root, 'aside', path.basename(one));
    fs.mkdirSync(path.join(root, 'aside'), { recursive: true });
    for (const one of others) fs.renameSync(path.join(ALL, one), aside(one));
    try { await runOn(ALL); } finally { for (const one of others) fs.renameSync(aside(one), path.join(ALL, one)); }
  },
};
interface Row { id: string; project: string | null }
const rows = () => sqlite.query("SELECT id, project FROM oracle_documents WHERE tenant_id = 'default' AND source_file LIKE '%oracle.md' ORDER BY id").all() as Row[];
const of = (project: string | null) => rows().filter((row) => row.project === project);
/** Of a page: how many rows it has, how many are closed, how many are read. */
async function look(project: string | null) {
  const ids = of(project).map(({ id }) => id), read = await Promise.all(ids.map((id) => readIn(undefined, id)));
  return { rows: ids.length > 0, closed: closedAmong(sqlite, ids).size === 0 ? 'none' : closedAmong(sqlite, ids).size === ids.length ? 'all' : 'some', read: read.filter(Boolean).length === ids.length };
}
const OPEN = { rows: true, closed: 'none', read: true }, SHUT = { rows: true, closed: 'all', read: false };

beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

for (const [shape, run] of Object.entries(RUNS))
  test(`a section of one project's page is a private note, ${shape}: that page is closed, the ones of the same name are not`, async () => {
    await learnBefore('relic', NOTE.join('\n'));
    // The parts of two pages have the same ids, where the row has the project in a column, and the first run keeps them: of each page more parts than of the one before.
    const PARTS = ['willow', 'alder', 'hazel', 'elder', 'chestnut', 'rowan'].map((tree) => lines(tree, 4));
    put(TWO, page(lines('garden', 4), NOTE)); put(THREE, page(...PARTS.slice(0, 4))); write(PAGE, page(...PARTS));
    await without(async () => { await run(TWO); await run(THREE); });
    for (const next of [countPrivateNotes, () => run(THREE), countPrivateNotes, () => move(), countPrivateNotes]) {
      await next();
      expect([await look(TWO), await look(THREE)]).toEqual([SHUT, OPEN]);
      for (const door of ['oracle_read by path', 'GET /api/file']) expect(await READERS[door]!(undefined, PAGE)).toContain('chestnut');
    }
    await reindex();
    expect([await look(TWO), await look(THREE), await look(null)]).toEqual([SHUT, OPEN, OPEN]);
  });

for (const first of ['before', 'after'] as const) for (const [shape, run] of Object.entries(RUNS)) for (const edited of [false, true])
  test(`the index of a private space had the page in the notes folder, and a project's page of that name was read ${first} that${edited ? ' and edited since' : ''}, ${shape}: each is judged by itself`, async () => {
    write(PAGE, page(lines('harbour', 4))); put(THREE, page(lines('willow', 4), lines('alder', 4)));
    if (first === 'before') await without(() => run(THREE));
    await oldRun('relic');
    if (first === 'after') await without(() => run(THREE));
    if (edited) put(THREE, page(lines('hazel', 4), lines('elder', 4)));
    refreshClosed(sqlite, repoRoot);
    const isShut = async () => { for (const door of ['oracle_read by path', 'GET /api/file']) expect([door, (await READERS[door]!(undefined, PAGE)).includes('harbour')]).toEqual([door, false]); };
    await isShut();
    for (const next of [() => run(THREE), countPrivateNotes, () => run(THREE)]) {
      await next(); await isShut();
      const ids = of(THREE).map(({ id }) => id);
      expect([closedAmong(sqlite, ids).size, await shownTo(undefined, PAGE, ids, edited ? 'hazel' : 'willow')]).toEqual([0, expect.arrayContaining(['search', 'list'])]);
    }
  });

test('both files have the same words: the row of the project came before the index of the private space, and the page stays open', async () => {
  const same = page(lines('willow', 4)); write(PAGE, same); put(THREE, same);
  await without(() => RUNS['the row has the project in a column']!(THREE)); await oldRun('relic');
  for (const next of [countPrivateNotes, () => reindex(), countPrivateNotes]) {
    await next();
    for (const door of ['oracle_read by path', 'GET /api/file']) expect([door, (await READERS[door]!(undefined, PAGE)).includes('willow')]).toEqual([door, true]);
  }
});
