/**
 * Hand-opened connections wait for a lock (src/db/busy-timeout.ts). SQLite's default busy_timeout is 0: the six
 * openers that set nothing failed with SQLITE_BUSY the moment another connection held the lock.
 */
import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { BUSY_TIMEOUT_MS, withBusyTimeout } from '@/db/busy-timeout.ts';

const timeoutOf = (db: Database) => (db.prepare('PRAGMA busy_timeout').get() as { timeout: number }).timeout;

describe('withBusyTimeout', () => {
  test('a plain connection starts at 0 and gets the default', () => {
    const db = new Database(':memory:');
    expect(timeoutOf(db)).toBe(0);
    expect(withBusyTimeout(db)).toBe(db);
    expect(timeoutOf(db)).toBe(BUSY_TIMEOUT_MS);
    withBusyTimeout(db, 250);
    expect(timeoutOf(db)).toBe(250);
  });

  test('every hand-opened connection to the main database goes through it', () => {
    const openers = [
      'src/indexer/arra-indexer.ts', 'src/db/count-worker.ts', 'src/routes/indexer/progress.ts',
      'src/vector/health.ts', 'src/routes/vector/indexer-source.ts', 'src/sessions/lens.ts',
    ];
    for (const file of openers) {
      const opens = readFileSync(file, 'utf8').split('\n').filter((line) => /new Database\((DB_PATH|path|dbPath)\b/.test(line));
      expect(opens.length, file).toBeGreaterThan(0);
      for (const line of opens) expect(line, file).toContain('withBusyTimeout(');
    }
  });
});
