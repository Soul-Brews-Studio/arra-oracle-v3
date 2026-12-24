// scripts/backfill-orphans.ts repairs notes of the default space. A note of another space, an old index copy of one, and a file
// of one are never written, copied or named.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, repoRoot, root, row, seed, write } from '@tests/_support/note-writers-kit.ts';
import { learnBefore, learnIn } from '@tests/_support/space-notes-kit.ts';

const run = (env: Record<string, string> = { ORACLE_PRIVATE_SPACES: 'relic' }, ...args: string[]) => {
  const done = Bun.spawnSync([process.execPath, 'scripts/backfill-orphans.ts', ...args], {
    cwd: path.resolve(import.meta.dir, '../../..'),
    env: { HOME: process.env.HOME!, PATH: '/usr/bin:/bin', NODE_ENV: 'test', ARRA_TEST_PRELOAD: process.env.ARRA_TEST_PRELOAD!, ORACLE_DATA_DIR: process.env.ORACLE_DATA_DIR!, ORACLE_DB_PATH: process.env.ORACLE_DB_PATH!, ORACLE_REPO_ROOT: repoRoot, ...env },
  });
  return { code: done.exitCode, out: done.stdout.toString() + done.stderr.toString() };
};
const drop = (file: string) => fs.unlinkSync(path.join(repoRoot, file));
const names = () => (fs.readdirSync(path.join(repoRoot, 'ψ'), { recursive: true }) as string[]).filter((name) => name.endsWith('.md')).sort();

test('with and without --fix: nothing of another space', async () => {
  for (const space of ['relic', 'cedar']) drop(row(await learnBefore(space, `the hush${space} dock`))!.source_file);
  const open = row(await learnIn('default', 'an open dock'))!.source_file;
  drop(open);
  // an index copy whose file was moved: only the journal knows the old name
  const from = 'ψ/memory/learnings/2026-12-01_hushmoved.md';
  seed({ id: 'learning_2026-12-01_hushmoved_0', sourceFile: from, createdBy: 'indexer', content: 'part of the hushmoved note' });
  write('ψ/tenants/relic/.moved-files.jsonl', `${JSON.stringify({ from, to: 'x', sha256: 'y' })}\n`);
  // a row an index run made for a space: nothing but its space says whose it is
  seed({ id: 'relic:run_0', sourceFile: 'ψ/memory/learnings/2026-12-01_hushrun.md', createdBy: 'indexer', content: 'the hushrun words' });
  dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = 'relic:run_0'").run();
  // a lost default note whose namesake lies in a private folder of another checkout
  seed({ id: 'namesake', sourceFile: 'ψ/memory/learnings/namesake.md', createdBy: 'oracle_learn', content: 'the open namesake' });
  const other = path.join(process.env.HOME!, 'Code/x/ψ/tenants/relic/memory/namesake.md');
  fs.mkdirSync(path.dirname(other), { recursive: true });
  fs.writeFileSync(other, 'the hushfile namesake');

  const before = names();
  const dry = run();
  expect([dry.code, names()]).toEqual([0, before]);
  const fixed = run(undefined, '--fix');
  expect(fixed.code).toBe(0);
  for (const { out } of [dry, fixed]) expect(out).not.toMatch(/hush/);
  expect(names().length).toBe(before.length + 2);
  expect(fs.readFileSync(path.join(repoRoot, open), 'utf-8')).toContain('an open dock');
  expect(fs.readFileSync(path.join(repoRoot, 'ψ/memory/learnings/namesake.md'), 'utf-8')).toBe('the open namesake\n');
});

test('without the list of private spaces it does nothing', () => {
  const before = names();
  const { code, out } = run({}, '--fix');
  expect(code).not.toBe(0);
  expect(out).toContain('ORACLE_PRIVATE_SPACES');
  expect(names()).toEqual(before);
});
