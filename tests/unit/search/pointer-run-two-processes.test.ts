/**
 * Two processes write the pointer index at once: an arra that reads a folder while an agent stores a note, or the server beside the indexer. Neither fails,
 * and neither writes an old list over what the other one added.
 */
import { expect, test } from 'bun:test';
import path from 'node:path';
import { createDatabase } from '@/db/index.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const ROUNDS = 150;
const preload = path.join(import.meta.dir, '../../_support/refuse-live-port.ts');

async function writer(file: string, name: string, how: 'add' | 'replace') {
  const run = Bun.spawn([process.execPath, path.join(import.meta.dir, 'fixtures/pointer-writer.ts'), file, name, String(ROUNDS), how], {
    env: { ...process.env, BUN_OPTIONS: `--preload ${preload}` }, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe',
  });
  const reader = run.stdout.getReader();
  await reader.read(); // ready
  return { go: () => { run.stdin.write('go\n'); run.stdin.end(); }, end: async () => ({ code: await run.exited, err: await new Response(run.stderr).text() }) };
}

async function both(first: 'add' | 'replace', second: 'add' | 'replace'): Promise<string[]> {
  const file = path.join(tempDir('pointer-two-'), 'oracle.db');
  createDatabase(file).storage.close();
  const writers = await Promise.all([writer(file, 'one', first), writer(file, 'two', second)]);
  for (const { go } of writers) go();
  for (const said of await Promise.all(writers.map(({ end }) => end()))) expect(said).toEqual({ code: 0, err: '' });
  const { sqlite, storage } = createDatabase(file);
  const rows = sqlite.query("SELECT doc_ids FROM oracle_pointer_index WHERE kind = 'topic' AND key LIKE 'shared-%'").all() as Array<{ doc_ids: string }>;
  storage.close();
  expect(rows).toHaveLength(40);
  expect(new Set(rows.map((row) => row.doc_ids)).size).toBe(1);
  return JSON.parse(rows[0]!.doc_ids) as string[];
}

test('both add: every note of both is there', async () => {
  const ids = await both('add', 'add');
  expect(ids.filter((id) => id.startsWith('one-'))).toHaveLength(ROUNDS);
  expect(ids.filter((id) => id.startsWith('two-'))).toHaveLength(ROUNDS);
}, 60_000);

test('one replaces its note again and again: every note that the other one added is there', async () => {
  const ids = await both('replace', 'add');
  expect(ids.filter((id) => id.startsWith('one-'))).toHaveLength(1);
  expect(ids.filter((id) => id.startsWith('two-'))).toHaveLength(ROUNDS);
}, 60_000);
