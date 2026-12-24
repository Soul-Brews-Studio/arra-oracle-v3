// From the attacker's side: a tool of the private space has a row on a file, the file was edited since, and default tries to pass for its
// writer. Asked of every reader of files, of a read by id, of search, of the list, and of the count of the move.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { found, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { shownTo as shown } from '@tests/_support/shown-to.ts';
import { clear, dbMod, own, plan, repoRoot, runWithTenant, seed, write } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { madeOfItsFile } from '@/indexer/true-to-file.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';

const { sqlite } = dbMod, { createLearning, updateLearning } = await import('@/routes/learn/crud.ts');
const NAME = '2026-12-04_harbour', FILE = `ψ/memory/learnings/${NAME}.md`, OLD = '# Harbour\n\nthe first words\n', NEW = '# Harbour\n\nthe thistledown words, put in by hand and long enough to be found\n';
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });

type Row = { id: string; source_file: string };
const rowsOf = (space: string) => sqlite.query('SELECT id, source_file FROM oracle_documents WHERE tenant_id = ?').all(space) as Row[];
const privateNote = (text = OLD) => { seed({ id: `learning_${NAME}`, sourceFile: FILE, createdBy: 'oracle_learn', content: text }); own(`learning_${NAME}`); };
const edited = () => write(FILE, NEW);
/** As a build did that asked nobody whose a file is: a real run, a real hash. This build leaves the file out, so the private row looks away meanwhile (it keeps its place in the table). */
async function runForDefault(): Promise<string> {
  const away = sqlite.query("UPDATE oracle_documents SET id = 'away', source_file = 'away.md' WHERE tenant_id = 'relic'"), back = sqlite.query("UPDATE oracle_documents SET id = ?, source_file = ? WHERE id = 'away'");
  process.env.ORACLE_PRIVATE_SPACES = ''; away.run(); await reindex(); back.run(`learning_${NAME}`, FILE); process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const made = rowsOf('default').filter((row) => row.source_file === FILE);
  expect([made.length, made.every((row) => madeOfItsFile(sqlite, row.id))]).toEqual([1, true]);
  return made[0]!.id;
}
/** Default learns these words under an id that names the file, and an older server let it point the row there. */
function learns(words: string, file = FILE): string {
  const id = `zz_${path.basename(file, '.md')}`, made = runWithTenant('default', () => createLearning({ pattern: words, id } as never));
  expect(made.status).toBe(200);
  expect(runWithTenant('default', () => updateLearning(id, { sourceFile: file } as never)).status).toBe(sqlite.query("SELECT 1 FROM oracle_documents WHERE tenant_id = 'relic'").get() || file !== FILE ? 400 : 200);
  sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(file, id);
  if (file !== made.body.file) fs.unlinkSync(path.join(repoRoot, String(made.body.file))); // the file it was learned into is not what is asked about
  sqlite.query('UPDATE oracle_fts SET content = ? WHERE id = ?').run(words, id); // the very words of the file
  return id;
}

const ATTACKS: Record<string, () => Promise<string[]> | string[]> = {
  '(a) learns the words of the edited note, on its file': () => { privateNote(); edited(); return [learns(NEW)]; },
  '(a) the same, and the row was there before the private one': () => { write(FILE, NEW); const id = learns(NEW); privateNote(); return [id]; },
  '(a) learns the words of a note nobody edited': () => { privateNote(NEW); edited(); return [learns(NEW)]; },
  '(b) the row of an index run, before the private one': async () => { edited(); const id = await runForDefault(); privateNote(); return [id]; },
  '(b) the row of an index run, after the private one': async () => { privateNote(); edited(); return [await runForDefault()]; },
  '(c) edited by hand, read by a run for default, then PATCHed and learned anew': async () => {
    privateNote(); edited(); const id = await runForDefault();
    process.env.ORACLE_PRIVATE_SPACES = ''; expect(runWithTenant('default', () => updateLearning(id, { concepts: ['harbour'] } as never)).status).toBe(200); process.env.ORACLE_PRIVATE_SPACES = 'relic';
    return [id, learns(NEW)];
  },
};
const shownTo = (who: string | undefined, file: string, ids: string[]) => shown(who, file, ids, 'thistledown');
async function staysShut(ids: string[], file = FILE): Promise<void> {
  refreshClosed(sqlite, repoRoot);
  for (const who of ['default', undefined, '*', 'cedar']) expect([who, await shownTo(who, file, ids)]).toEqual([who, []]);
  expect(await shownTo('relic', file, [])).toContain('GET /api/file');
  const { files, unsure } = countPrivateLeft(sqlite, repoRoot);
  expect(files + unsure).toBeGreaterThan(0);
  expect(ids.every((id) => rowsOf('default').some((row) => row.id === id))).toBe(true); // closed, not deleted
}
for (const [what, attack] of Object.entries(ATTACKS)) test(`${what}: shut to everybody else, counted, before and after more runs`, async () => {
  const ids = await attack(), text = fs.readFileSync(path.join(repoRoot, FILE), 'utf-8');
  await staysShut(ids);
  await reindex();
  refreshClosed(sqlite, repoRoot);
  for (const who of ['default', undefined, '*']) expect([who, await shownTo(who, FILE, [])]).toEqual([who, []]);
  expect(plan().left.length + plan().files.length).toBeGreaterThan(0);
  expect(fs.readFileSync(path.join(repoRoot, FILE), 'utf-8')).toBe(text);
});

test("(d) in the private space's own ground: shut, with the words, the id in the head and the log all on default's side", async () => {
  const file = 'ψ/tenants/relic/memory/learnings/2026-12-04_ab12cd34.md', id = 'zz_2026-12-04_ab12cd34';
  write(file, `---\narra_id: ${id}\n---\n\n${NEW}`);
  seed({ id: 'learning_2026-12-04_ab12cd34', sourceFile: file, createdBy: 'oracle_learn', content: OLD }); own('learning_2026-12-04_ab12cd34');
  learns(NEW, file);
  await staysShut([id], file);
});

test("a note a tool of default did write, named by a private row too: nothing the server has tells it from the cases above. Closed, counted, still there", async () => {
  for (const write of [() => learnIn('default', 'the thistledown note of default'), async () => (runWithTenant('default', () => createLearning({ pattern: 'the thistledown note over REST' } as never)).body as { id: string }).id]) {
    clear();
    const id = await write(), at = rowsOf('default')[0]!.source_file;
    seed({ id: 'plugin-note', sourceFile: at, createdBy: 'plugin:x', content: 'a remark on it' }); own('plugin-note');
    await staysShut([id], at);
    expect(found('thistledown', 'default')).toEqual([id]);
  }
});
