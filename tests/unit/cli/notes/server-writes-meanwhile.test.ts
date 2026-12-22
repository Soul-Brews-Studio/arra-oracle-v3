// #3456: a running server writes between a read and the change that follows it. What it wrote must stay.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { cleanGoneNotes } from '@/cli/notes/clean.ts';
import { clearsEveryLink, removeNotes } from '@/cli/notes/remove.ts';
import { notes, pointer, rawDelete, seedNote, tablesHolding, world } from './_kit.ts';

/** Runs `write` on another connection right after the first `.all()` of a statement that matches. */
function between(file: string, matches: RegExp, write: (server: Database) => void) {
  const mine = new Database(file), server = new Database(file), query = mine.query.bind(mine);
  const seen = { written: false };
  mine.query = ((sql: string) => {
    const statement = query(sql);
    if (!matches.test(sql)) return statement;
    return { all: (...args: string[]) => { const rows = statement.all(...args); if (!seen.written) { seen.written = true; write(server); } return rows; } };
  }) as typeof mine.query;
  return { mine, seen, close: () => { mine.close(); server.close(); } };
}
const PAGE = /^SELECT id, tenant_id, doc_ids FROM oracle_pointer_index/;
const addLive = (server: Database) => server.run(`UPDATE oracle_pointer_index SET doc_ids = '["a","b","live"]' WHERE id = 'default:topic:shared'`);

test('clean: an entry added to a pointer list after it was read stays', async () => {
  const w = world((s) => { for (const id of ['a', 'b', 'live']) seedNote(s, id); s.run(`UPDATE oracle_pointer_index SET doc_ids = '["a","b"]' WHERE id = 'default:topic:shared'`); rawDelete(s, 'a', 'b'); });
  const run = between(w.dbPath, PAGE, addLive);
  await cleanGoneNotes(run.mine);
  run.close();
  expect(run.seen.written).toBe(true);
  expect(w.use((s) => pointer(s, 'default', 'shared'))).toEqual(['live']);
});

test('remove: the same, and a listed note that moved to another space stays with its lists', async () => {
  const w = world((s) => { for (const id of ['a', 'b', 'live', 'moves']) seedNote(s, id); s.run(`UPDATE oracle_pointer_index SET doc_ids = '["a","b"]' WHERE id = 'default:topic:shared'`); });
  const run = between(w.dbPath, PAGE, (server) => {
    addLive(server);
    server.run("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES ('blue', 'blue', 'active', 1, 1)");
    server.run("UPDATE oracle_documents SET tenant_id = 'blue' WHERE id = 'moves'");
    server.run("UPDATE oracle_pointer_index SET tenant_id = 'blue' WHERE id = 'default:topic:own-moves'");
  });
  await removeNotes(run.mine, 'default', ['a', 'b', 'moves'], { batch: 1 });
  run.close();
  w.use((s) => {
    expect(notes(s)).toEqual(['live', 'moves']);
    expect([pointer(s, 'default', 'shared'), pointer(s, 'default', 'own-moves')]).toEqual([['live'], ['moves']]);
    expect(tablesHolding(s, 'moves')).toContain('oracle_entity_links');
  });
});

test('foreign_keys: off when removeDocuments clears every table itself, on when another table links to notes', async () => {
  for (const linked of [false, true]) {
    const w = world((s) => {
      seedNote(s, 'a'); seedNote(s, 'b');
      if (!linked) return;
      s.run('CREATE TABLE plugin_marks (note TEXT REFERENCES oracle_documents(id) ON DELETE CASCADE)');
      s.run("INSERT INTO plugin_marks VALUES ('a'), ('b')");
    });
    const mine = new Database(w.dbPath);
    expect(clearsEveryLink(mine)).toBe(!linked);
    await removeNotes(mine, 'default', ['a']);
    expect(mine.query('PRAGMA foreign_keys').values()).toEqual([[linked ? 1 : 0]]);
    if (linked) expect(mine.query('SELECT note FROM plugin_marks').values()).toEqual([['b']]);
    mine.close();
  }
});
