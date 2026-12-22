// #3388: rows of a vault the run now leaves out. File gone from disk: the row goes. File still there: the row stays. The run itself never fails for it.
import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { createDatabase } from '@/db/index.ts';
import { OracleIndexer } from '@/indexer/index.ts';
import { createIndexerConfig } from '@/indexer/runner.ts';
import { linkRoot, restoreLinkEnv } from './kit.ts';

const savedForce = process.env.ORACLE_FORCE_REINDEX;
afterEach(() => { restoreLinkEnv(); if (savedForce === undefined) delete process.env.ORACLE_FORCE_REINDEX; else process.env.ORACLE_FORCE_REINDEX = savedForce; });

const OURS = 'ψ/memory/learnings', THEIRS = 'github.com/relic/r/ψ/memory/learnings';

/** Index `ours` root notes and `theirs` notes of a project that becomes private afterwards. */
async function world(ours: number, theirs: number) {
  delete process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_FORCE_REINDEX;
  const k = linkRoot('scope-left-out-');
  for (let i = 0; i < ours; i++) k.put(`root/${OURS}/our-${i}.md`, `# Our ${i}\n\nA made-up shared note, number ${i}.\n`);
  for (let i = 0; i < theirs; i++) k.put(`root/${THEIRS}/their-${i}.md`, `# Their ${i}\n\nA made-up project note, number ${i}.\n`);
  const dbPath = k.at('data/oracle.db');
  const run = async () => { const ix = new OracleIndexer({ ...createIndexerConfig(k.at('root')), dbPath }); try { await ix.index({ backup: false }); } finally { await ix.close(); } };
  const files = () => {
    const { sqlite, storage } = createDatabase(dbPath);
    try { return (sqlite.query('SELECT DISTINCT source_file AS f FROM oracle_documents ORDER BY f').all() as Array<{ f: string }>).map((r) => path.basename(r.f, '.md')); } finally { storage.close(); }
  };
  const drop = (dir: string, ...names: string[]) => { for (const n of names) fs.unlinkSync(k.at(`root/${dir}/${n}.md`)); };
  await run();
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  return { run, files, drop, at: k.at, put: k.put };
}

test('a deleted note loses its row, a note that is still there keeps it', async () => {
  const w = await world(3, 2);
  w.drop(THEIRS, 'their-0');
  await w.run();
  expect(w.files()).toEqual(['their-1', 'our-0', 'our-1', 'our-2']);
});

test('most of the left-out rows gone: the run still finishes, and removes its own stale rows', async () => {
  const w = await world(3, 8);
  w.drop(THEIRS, ...Array.from({ length: 7 }, (_, i) => `their-${i}`));
  w.drop(OURS, 'our-0');
  await w.run();
  expect(w.files().filter((f) => f.startsWith('our'))).toEqual(['our-1', 'our-2']);
  expect(w.files().filter((f) => f.startsWith('their'))).toHaveLength(8); // over half of all rows: kept until forced
  process.env.ORACLE_FORCE_REINDEX = '1';
  await w.run();
  expect(w.files()).toEqual(['their-7', 'our-1', 'our-2']);
});

test('left-out rows that are still there count in the total, so a run that passed before still passes', async () => {
  const w = await world(4, 6);
  w.drop(OURS, 'our-0', 'our-1', 'our-2');
  await w.run();
  expect(w.files().filter((f) => f.startsWith('our'))).toEqual(['our-3']);
  expect(w.files().filter((f) => f.startsWith('their'))).toHaveLength(6);
});

test('the guard still stops a run whose own files are mostly gone', async () => {
  const w = await world(4, 1);
  w.drop(OURS, 'our-0', 'our-1', 'our-2');
  await expect(w.run()).rejects.toThrow('Refusing to delete');
  expect(w.files()).toHaveLength(5);
});

test.skipIf(process.getuid?.() === 0)('a folder that cannot be read is not a deleted one: its rows stay', async () => {
  const w = await world(4, 1);
  w.put('root/github.com/relic/r/ψ/memory/resonance/other.md', '# Other\n\nA made-up note in a folder that can be read.\n'); // so the run sees this vault
  const folder = w.at(`root/${THEIRS}`);
  fs.chmodSync(folder, 0o000);
  try { await w.run(); } finally { fs.chmodSync(folder, 0o755); }
  expect(w.files()).toHaveLength(5);
});
