// #3456: after an undo the restored database says it has vectors that the index run since then removed. The commands the guide
// gives for that are taken from the guide and run for real, against a made-up embedder.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { seedNote, world } from './_kit.ts';

const REPO = path.resolve(import.meta.dir, '../../../..');
const undo = fs.readFileSync(path.join(REPO, 'docs/removing-notes.md'), 'utf8').split('## Undo')[1]!.split('\n## ')[0]!;
const commands = [...undo.matchAll(/^ +bun (src\/scripts\/index-model\.ts) <model>(.*)$/gm)].map((found) => [found[1]!, ...found[2]!.trim().split(' ').filter(Boolean)]);

test('the vector commands of the undo bring the vectors of the notes back', async () => {
  const w = world((s) => {
    for (const id of ['a', 'b', 'c']) {
      seedNote(s, id);
      const text = `note ${id}: a made-up text about boats that is long enough to be given a vector`;
      s.query('UPDATE oracle_fts SET content = ? WHERE id = ?').run(text, id);
      s.query('INSERT OR REPLACE INTO oracle_document_content (id, content) VALUES (?, ?)').run(id, text);
    }
  });
  using embedder = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
    const { input } = (await request.json().catch(() => ({ input: [] }))) as { input: string | string[] };
    return Response.json({ embeddings: [input].flat().map((text) => Array.from({ length: 1024 }, (_, i) => ((text.length + i) % 7) + 1)) });
  } });
  const index = async (script: string, ...flags: string[]) => {
    const env = { ...process.env, HOME: w.home, ORACLE_DATA_DIR: w.dir, ORACLE_DB_PATH: w.dbPath, ORACLE_VECTOR_DB_PATH: path.join(w.root, 'vectors'), OLLAMA_BASE_URL: embedder.url.origin };
    const child = Bun.spawn([process.execPath, script, 'bge-m3', ...flags], { cwd: REPO, env, stdout: 'pipe', stderr: 'pipe' });
    const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    const done = JSON.parse(/=== Done ===\n(\{[^]*?\n\})/.exec(out)?.[1] ?? '{}') as { embedded?: number; deleted?: number; missing_ids?: string[] };
    return { code, err, embedded: done.embedded, deleted: done.deleted, missing: done.missing_ids };
  };
  const script = commands[0]![0]!;
  expect(await index(script)).toMatchObject({ code: 0, embedded: 3 });
  expect((await w.apply('remove', '--space', 'default', 'a')).code).toBe(0);
  expect(await index(script)).toMatchObject({ code: 0, deleted: 1 });

  for (const side of ['', '-wal', '-shm']) fs.rmSync(`${w.dbPath}${side}`, { force: true });
  fs.copyFileSync(path.join(w.backup, 'oracle.db'), w.dbPath);
  const runs = [];
  for (const [file, ...flags] of commands) runs.push(await index(file!, ...flags));
  expect(runs.map((run) => [run.code, run.embedded, run.missing])).toEqual([[1, 0, ['a']], [0, 1, []]]);
  // One more run finds nothing to do: every vector the database claims is in the store.
  expect(await index(script)).toMatchObject({ code: 0, embedded: 0, missing: [] });
  const db = new Database(w.dbPath, { readonly: true });
  expect(db.query("SELECT chunk_id FROM vector_index_manifest WHERE model_key = 'bge-m3' ORDER BY 1").values()).toEqual([['a'], ['b'], ['c']]);
  db.close();
}, 60_000);
