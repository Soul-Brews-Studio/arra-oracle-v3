/** host.db: core's connection, read-only unless the manifest says write; one guard seam for #3132. */
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let mod: typeof import('@/plugins/sdk/db.ts');
beforeAll(async () => { env = await openSdkTestDb(); mod = await import('@/plugins/sdk/db.ts'); });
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

describe('host.db with write declared', () => {
  test('run changes rows and reports changes', () => {
    const db = mod.createHostDb('p', true);
    const out = db.run("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)", ['w', '1', 1]);
    expect(out.changes).toBe(1);
    expect(db.get('SELECT value FROM settings WHERE key = ?', ['w'])).toEqual({ value: '1' });
  });

  test('transaction commits, and rolls back when the callback throws', () => {
    const db = mod.createHostDb('p', true);
    db.transaction((tx) => { tx.run("INSERT INTO settings (key, value, updated_at) VALUES ('t1', '1', 1)"); });
    expect(db.get('SELECT 1 AS ok FROM settings WHERE key = ?', ['t1'])).toEqual({ ok: 1 });
    expect(() => db.transaction((tx) => { tx.run("INSERT INTO settings (key, value, updated_at) VALUES ('t2', '1', 1)"); throw new Error('abort'); })).toThrow('abort');
    expect(db.get('SELECT 1 AS ok FROM settings WHERE key = ?', ['t2'])).toBeNull();
  });

  test('an async transaction callback is refused (the transaction would commit before it finished)', () => {
    const db = mod.createHostDb('p', true);
    expect(() => db.transaction(async () => 1)).toThrow('synchronous');
  });

  test('the write guard (the seam #3132 fills) sees the plugin and the statement and can refuse', () => {
    const seen: string[] = [];
    mod.setHostDbWriteGuard((plugin, sql) => { seen.push(`${plugin}: ${sql}`); if (/oracle_documents/.test(sql)) throw new Error('not your table'); });
    const db = mod.createHostDb('p', true);
    expect(() => db.run('DELETE FROM oracle_documents')).toThrow('not your table');
    db.run("INSERT INTO settings (key, value, updated_at) VALUES ('g', '1', 1)");
    expect(seen).toEqual(['p: DELETE FROM oracle_documents', "p: INSERT INTO settings (key, value, updated_at) VALUES ('g', '1', 1)"]);
    expect(count()).toBe(2);
  });
});
