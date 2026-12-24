// Whoever learned a note: somebody edits the file by hand, and the next index run finds his words, in the note's own row and in no second one beside it. With a project the head of the file has to name it.
// oracle_learn writes it there. POST /api/learn does not: anybody may send it any name and any project, and with the project in the head his file would pass for a page of that project, and a run would write his words
// over the page's rows (the second table).
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { found, longText, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, read, repoRoot, root, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { handleLearn } from '@/tools/learn.ts';
import { toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';

const { sqlite } = dbMod, PROJECT = 'github.com/acme/one', NOTE = 'the pier before the sun is up and the first boat of the day\n\nthe ferrymark leaves it when the lamp is lit';
beforeEach(() => { clear(); delete process.env.ORACLE_PRIVATE_SPACES; });

const DOORS: Record<string, (project?: string) => Promise<string>> = {
  'POST /api/learn': async (project) => String((await call('POST', '/api/learn', { pattern: NOTE, ...project ? { project } : {} })).body.id),
  oracle_learn: async (project) => toolJson(await runWithTenant(undefined, () => handleLearn(toolContext(), { pattern: NOTE, ...project ? { project } : {} } as never))).out.id as string,
};
for (const [door, learn] of Object.entries(DOORS)) for (const project of [undefined, ...door === 'oracle_learn' ? [PROJECT] : []]) test(`${door} ${project ? 'for a project' : 'without a project'}`, async () => {
  const id = await learn(project), file = sourceOf(id)!, of = () => sqlite.query('SELECT DISTINCT project FROM oracle_documents WHERE source_file = ?').all(file);
  await reindex(); expect([found('ferrymark', 'default').length > 0, found('lanternmark', 'default')]).toEqual([true, []]);
  write(file, read(file).replaceAll('ferrymark', 'lanternmark')); await reindex();
  expect([found('ferrymark', 'default'), found('lanternmark', 'default').length > 0, of()]).toEqual([[], true, [{ project: project ?? null }]]);
});

const ALL = path.join(root, 'data/all-vaults'), words = () => sqlite.query("SELECT d.id, f.content FROM oracle_documents d JOIN oracle_fts f ON f.id = d.id WHERE d.created_by = 'indexer' ORDER BY d.id").all();
const PAGES: Record<string, { name: string; old?: true; head?: string; his: Record<string, unknown> }> = {
  'under the name of a page that is no learning': { name: 'ψ/memory/resonance/quay.md', his: { sourceFile: 'ψ/memory/resonance/quay.md' } },
  'under the name of a learning and the id an older build began its rows with': { name: 'ψ/memory/learnings/2026-12-03_quay.md', old: true, his: { sourceFile: 'ψ/memory/learnings/2026-12-03_quay.md', id: 'learning_2026-12-03_quay' } },
  'under that id alone': { name: 'ψ/memory/learnings/2026-12-03_quay.md', old: true, his: { id: 'learning_2026-12-03_quay' } },
  'under the id the page gives itself, which is its name': { name: 'ψ/memory/learnings/2026-12-03_quay.md', head: '---\nid: 2026-12-03_quay\n---\n\n', his: { id: '2026-12-03_quay' } },
};
for (const [how, { name, old, head = '', his }] of Object.entries(PAGES)) for (const isThere of [true, false]) test(`somebody learns a note for a project ${how}, and that page is ${isThere ? 'there' : 'gone'}: the next run of the notes folder leaves its rows as they are`, async () => {
  fs.rmSync(ALL, { recursive: true, force: true }); const folder = path.join(ALL, PROJECT), at = path.join(folder, name), run = (repo: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: repo, append: true, backup: false }));
  fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, `${head}# Quay\n\n## One\n\n${longText('quaymark')}\n\n## Two\n\n${longText('wallmark')}\n`); await run(folder);
  if (old) { sqlite.exec('PRAGMA foreign_keys = OFF'); for (const table of ['oracle_documents', 'oracle_fts']) sqlite.query(`UPDATE ${table} SET id = replace(id, 'ψ/memory/learnings/', '')`).run(); sqlite.exec('PRAGMA foreign_keys = ON'); }
  const before = words(); if (!isThere) fs.unlinkSync(at);
  const { status } = await call('POST', '/api/learn', { pattern: `# Quay\n\n## One\n\n${longText('strangermark')}\n\n## Two\n\nanything\n`, project: PROJECT, ...his });
  await run(repoRoot); const after = words() as Array<{ id: string }>;
  expect([before.length > 1, status, after.filter(({ id }) => (before as Array<{ id: string }>).some((row) => row.id === id))]).toEqual([true, 200, before]);
  fs.rmSync(ALL, { recursive: true, force: true });
});
