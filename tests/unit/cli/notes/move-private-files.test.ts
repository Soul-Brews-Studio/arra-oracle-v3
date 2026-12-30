// `notes move-private-files`: a private note in the shared folder goes to the space's own. Counts first, backup, then per
// file copy, row, remove; a run that dies at any step leaves every note readable and the next run finishes it.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { found, reindex } from '@tests/_support/space-notes-kit.ts';
import { rowsOf } from '@tests/_support/note-writers-kit.ts';
import { backup, count, dbMod, dbPath, exists, fileOf, move, oldTrace, plan, read, readIn, repoRoot, seed, sourceOf as rowSource, write } from '@tests/_support/move-notes-kit.ts';
import { movePrivateFiles } from '@/cli/notes/move-private.ts';

let round = 0;
const ids = () => [`learning_2026-12-03_mossgate-one-${round}`, `learning_2026-12-04_mossgate-two-${round}`];

beforeEach(() => {
  round += 1;
  for (const id of ids()) {
    seed({ id, sourceFile: fileOf(id), createdBy: 'oracle_learn', content: `# Mossgate\n\nmossgate text of ${id}\n`, file: true });
    dbMod.sqlite.prepare("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = ?").run(id);
  }
});

test('the plan counts and changes nothing', () => {
  const [relic] = plan().counts;
  expect(relic).toEqual({ space: 'relic', notes: 2, traces: 0, distilled: 0, copies: 0, overrides: 0, finish: 0, indexed: 0, missing: 0, vault: 0, outside: 0, unsure: 0, back: 0, same: 0, unread: 0 });
  for (const id of ids()) expect(exists(fileOf(id))).toBe(true);
  expect(exists('ψ/tenants')).toBe(false);
  expect(move().moved).toBe(2);
});

test('after the move the space finds and reads every note, and an index run finds nothing of them', async () => {
  const trace = 'ψ/memory/learnings/2026-12-05_trace-mossgate.md';
  oldTrace('moss', 'relic', [trace], { writes: trace, text: 'mossgate trace text' });
  const shared = 'ψ/memory/tier-overrides.json';
  write(shared, JSON.stringify({ [fileOf(ids()[0]!)]: 'dream', 'ψ/learn/open.md': 'dream' }));
  const before = found('mossgate', 'relic');
  expect(move()).toEqual({ moved: 3, finished: 0, rows: 2, given: 0, copies: 0, overrides: 1, edited: 0, left: 0, failed: [] });
  for (const id of ids()) {
    const row = dbMod.sqlite.prepare('SELECT source_file FROM oracle_documents WHERE id = ?').get(id) as { source_file: string };
    expect(row.source_file).toMatch(/^ψ\/tenants\/relic\/memory\/learnings\/2026-12-0\d_[0-9a-f]{12}\.md$/);
    expect(exists(fileOf(id))).toBe(false);
    expect(await readIn('relic', id)).toContain(`mossgate text of ${id}`);
    expect(await readIn('default', id)).toBe('');
  }
  expect(JSON.parse(read(shared))).toEqual({ 'ψ/learn/open.md': 'dream' });
  expect(Object.keys(JSON.parse(read('ψ/tenants/relic/memory/tier-overrides.json')))).toEqual([rowSource(ids()[0]!)]);
  expect(exists(trace)).toBe(false);
  const list = JSON.parse((dbMod.sqlite.prepare("SELECT found_learnings AS f FROM trace_log WHERE trace_id = 'moss'").get() as { f: string }).f) as string[];
  expect(exists(list[0]!)).toBe(true);
  write('ψ/memory/learnings/2026-12-06_plain.md', '# Plain\n\na shared note\n');
  await reindex();
  await reindex('relic');
  expect(found('mossgate', 'default')).toEqual([]);
  expect(found('mossgate', 'relic')).toEqual(expect.arrayContaining(before)); // plus the trace's own file, which had no row
  expect(plan().files).toEqual([]);
});

test('a file another space\'s note names too stays, a copy an old index run made goes', () => {
  const [one, two] = ids();
  seed({ id: `copy-${round}`, sourceFile: fileOf(one!), createdBy: 'indexer' });
  seed({ id: `other-${round}`, sourceFile: fileOf(two!), createdBy: 'oracle_learn' });
  expect(count()).toMatchObject({ notes: 1, copies: 1, unsure: 1 });
  expect(move()).toMatchObject({ moved: 1, copies: 1 });
  expect(rowSource(`copy-${round}`)).toBeUndefined();
  expect(rowsOf(fileOf(two!)).length).toBe(2);
  expect(exists(fileOf(two!))).toBe(true);
});

test('the backup holds the database and every file, and a folder in use or in ψ is refused', () => {
  const dir = backup();
  const opts = { sqlite: dbMod.sqlite, dbPath, root: repoRoot, plan: plan(), backup: dir };
  expect(() => movePrivateFiles({ ...opts, backup: path.join(repoRoot, 'ψ', 'backup') })).toThrow('may not lie in ψ');
  movePrivateFiles(opts);
  expect(fs.existsSync(path.join(dir, 'oracle.db'))).toBe(true);
  for (const id of ids()) expect(fs.readFileSync(path.join(dir, 'files', fileOf(id)), 'utf-8')).toContain(id);
  expect(() => movePrivateFiles({ ...opts, plan: { ...opts.plan, files: [] } })).toThrow('not empty');
});
