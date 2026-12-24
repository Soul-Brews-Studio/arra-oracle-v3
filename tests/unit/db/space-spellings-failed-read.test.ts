// The stored spellings of space ids are read once per database handle, but a read that failed (a busy database) is not
// kept: the next request reads again, so old-case rows do not stay hidden until a restart (#3388).
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { legacySpellingsIn } from '@/db/space-spellings.ts';

test('a failed read is tried again; a full read is kept', () => {
  const real = new Database(':memory:');
  real.exec("CREATE TABLE notes (id TEXT, tenant_id TEXT); INSERT INTO notes VALUES ('a', 'Blue'), ('b', 'blue');");
  let busy = true;
  let reads = 0;
  const handle = { prepare: (sql: string) => {
    if (/DISTINCT tenant_id|MIN\(tenant_id\)/.test(sql)) { reads++; if (busy) throw new Error('database is locked'); }
    return real.prepare(sql);
  } } as never;

  expect(legacySpellingsIn(handle, 'blue')).toEqual([]);
  busy = false;
  expect(legacySpellingsIn(handle, 'blue')).toEqual(['Blue']);
  const after = reads;
  expect(legacySpellingsIn(handle, 'blue')).toEqual(['Blue']);
  expect(reads).toBe(after);
});
