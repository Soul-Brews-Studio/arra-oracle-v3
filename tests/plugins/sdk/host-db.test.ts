/** host.db: core's connection, read-only unless the manifest says write; one guard seam for #3132. */
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let mod: typeof import('@/plugins/sdk/db.ts');
beforeAll(async () => {
  env = await openSdkTestDb(); mod = await import('@/plugins/sdk/db.ts');
  env.dbMod.sqlite.exec('CREATE TABLE p_notes (id INTEGER PRIMARY KEY, body TEXT)');
  env.dbMod.sqlite.exec('CREATE TABLE q_notes (id INTEGER PRIMARY KEY, body TEXT)');
  const claim = env.dbMod.sqlite.prepare('INSERT INTO plugin_tables (table_name, plugin, adopted_at) VALUES (?, ?, ?)');
  claim.run('p_notes', 'p', 1); claim.run('q_notes', 'q', 1); // what plugin-db.ts records when a plugin's migrations ran (#3132)
});
afterEach(() => mod.setHostDbWriteGuard(null));
afterAll(() => env.close());

const count = () => (env.dbMod.sqlite.prepare('SELECT COUNT(*) AS n FROM oracle_documents').get() as { n: number }).n;

describe('host.db read-only', () => {
  test('all and get read', () => {
    const db = mod.createHostDb('p', false);
    expect(db.all('SELECT id FROM oracle_documents WHERE id = ?', ['doc-widget'])).toEqual([{ id: 'doc-widget' }]);
    expect(db.get('SELECT COUNT(*) AS n FROM oracle_documents')).toEqual({ n: 2 });
    expect(db.get('SELECT id FROM oracle_documents WHERE id = ?', ['nope'])).toBeNull();
  });

  test('run and transaction are refused, naming the manifest line', () => {
    const db = mod.createHostDb('p', false);
    expect(() => db.run("DELETE FROM oracle_documents")).toThrow('plugin p cannot write');
    expect(() => db.transaction(() => 1)).toThrow('"write": ["db"]');
    expect(count()).toBe(2);
  });

  test('a write smuggled through all() is refused by SQLite itself, including a CTE delete, and the connection is writable again after', () => {
    const db = mod.createHostDb('p', false);
    expect(() => db.all("DELETE FROM oracle_documents RETURNING id")).toThrow(/readonly/i);
    expect(() => db.all("WITH gone AS (SELECT id FROM oracle_documents) DELETE FROM oracle_documents WHERE id IN (SELECT id FROM gone) RETURNING id")).toThrow(/readonly/i);
    expect(count()).toBe(2);
    env.dbMod.sqlite.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('probe', '1', 1)").run(); // not left query_only
  });
});

const note = (n: number) => `INSERT INTO p_notes (id, body) VALUES (${n}, 'x')`;

describe('host.db with write declared', () => {
  test('run changes rows and reports changes', () => {
    const db = mod.createHostDb('p', true);
    const out = db.run('INSERT INTO p_notes (id, body) VALUES (?, ?)', [1, 'w']);
    expect(out.changes).toBe(1);
    expect(db.get('SELECT body FROM p_notes WHERE id = ?', [1])).toEqual({ body: 'w' });
    expect(db.run("UPDATE p_notes SET body = 'v' WHERE id = 1").changes).toBe(1);
    expect(db.run('DELETE FROM p_notes WHERE id = 1').changes).toBe(1);
  });

  test('a plugin writes only the tables it owns in plugin_tables (#3132): core tables, other plugins\' tables and unknown shapes are refused', () => {
    const db = mod.createHostDb('p', true);
    expect(() => db.run("DELETE FROM oracle_documents")).toThrow(/may write only tables it owns.*"oracle_documents", which this plugin does not own/);
    expect(() => db.run("INSERT INTO q_notes (id, body) VALUES (1, 'x')")).toThrow('"q_notes", which this plugin does not own');
    expect(() => db.run("INSERT INTO settings (key, value, updated_at) VALUES ('z', '1', 1)")).toThrow('does not own');
    expect(() => db.run('DROP TABLE p_notes')).toThrow('DROP TABLE is never allowed');
    expect(() => db.run('ALTER TABLE p_notes RENAME TO gone')).toThrow('RENAME');
    expect(() => db.run('WITH x AS (SELECT 1) DELETE FROM oracle_documents')).toThrow('unsupported statement');
    expect(() => db.run("INSERT INTO p_notes (id, body) SELECT 7, 'ok'; DELETE FROM oracle_documents")).toThrow('does not own');
    expect(count()).toBe(2);
    expect(db.run("INSERT INTO p_notes (id, body) SELECT id, 'copied' FROM q_notes").changes).toBe(0); // reading another plugin's table is fine
  });

  test('a plugin that owns nothing writes nothing, even with write declared', () => {
    expect(() => mod.createHostDb('stranger', true).run(note(1))).toThrow('does not own');
  });

  test('transaction commits, and rolls back when the callback throws', () => {
    const db = mod.createHostDb('p', true);
    db.transaction((tx) => { tx.run(note(11)); });
    expect(db.get('SELECT 1 AS ok FROM p_notes WHERE id = 11')).toEqual({ ok: 1 });
    expect(() => db.transaction((tx) => { tx.run(note(12)); throw new Error('abort'); })).toThrow('abort');
    expect(db.get('SELECT 1 AS ok FROM p_notes WHERE id = 12')).toBeNull();
    expect(() => db.transaction((tx) => { tx.run('DELETE FROM oracle_documents'); })).toThrow('does not own');
    expect(count()).toBe(2);
  });

  test('an async transaction callback is refused (the transaction would commit before it finished)', () => {
    const db = mod.createHostDb('p', true);
    expect(() => db.transaction(async () => 1)).toThrow('synchronous');
  });

  test('setHostDbWriteGuard replaces the ownership check, and null brings it back', () => {
    const seen: string[] = [];
    mod.setHostDbWriteGuard((plugin, sql) => { seen.push(`${plugin}: ${sql}`); if (/p_notes/.test(sql)) throw new Error('not even yours'); });
    const db = mod.createHostDb('stranger', true);
    expect(() => db.run(note(21))).toThrow('not even yours');
    db.run("INSERT INTO settings (key, value, updated_at) VALUES ('g', '1', 1)"); // the custom guard decides, not plugin_tables
    expect(seen).toHaveLength(2);
    mod.setHostDbWriteGuard(null);
    expect(() => db.run("INSERT INTO settings (key, value, updated_at) VALUES ('g2', '1', 1)")).toThrow('does not own');
  });
});
