// A rebuild from the files brings back what is in a file. The dry run of the move says, by space, how many notes are in none: for those `oracle.db` is the only
// copy, and a person who counts on the files has to know it before.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, dbPath, fileOf, oldNote, repoRoot, root, seed } from '@tests/_support/move-notes-kit.ts';
import { noteMinedFolder } from '@/indexer/row-source.ts';

const CLI = path.resolve(import.meta.dir, '../../../../src/cli/index.ts');
const dry = () => { const child = Bun.spawnSync([process.execPath, 'run', CLI, 'notes', 'move-private-files'], { env: { ...process.env, NODE_ENV: 'test', ORACLE_DB_PATH: dbPath, ORACLE_REPO_ROOT: repoRoot } }); return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() }; };
const line = () => { const { code, text } = dry(); return [code, text.split('\n').filter((one) => /no file here/.test(one))]; };
beforeEach(() => { clear(); });

test('notes that no file holds, by space; a long one counts once, a mined page has its file elsewhere, and no name is printed', () => {
  oldNote('learning_2026-12-02_first');
  seed({ id: 'open', sourceFile: fileOf('open'), createdBy: 'oracle_learn', file: true });
  expect(line()).toEqual([0, []]);
  for (const id of ['title-1', 'title-2__chunk_0', 'title-2__chunk_1']) { seed({ id, sourceFile: `sessions/${id}`, createdBy: 'oracle_learn', content: 'words over http' }); dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic', created_by = 'api_doc' WHERE id = ?").run(id); }
  seed({ id: 'gone', sourceFile: fileOf('gone'), createdBy: 'oracle_learn' });
  for (const n of [0, 1]) seed({ id: `retro_away_${n}`, sourceFile: 'ψ/memory/retrospectives/away.md', createdBy: 'indexer' }); // two sections of one file
  const pages = path.join(root, 'pages'); fs.mkdirSync(pages); fs.writeFileSync(path.join(pages, 'a.md'), 'a page\n'); noteMinedFolder(dbMod.sqlite, pages); // `arra mine` read it there
  seed({ id: 'a-mined-page', sourceFile: 'mine/pages/a.md', createdBy: 'mine' });
  const [code, lines] = line();
  expect([code, lines]).toEqual([0, [expect.stringContaining('default 2, relic 2')]]);
  expect(lines![0 as never]).not.toMatch(/title|gone|away|sessions/);
}, 30_000);
