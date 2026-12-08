import { describe, expect, it } from 'bun:test';
import Database from 'bun:sqlite';
import { DAEMON_MOVED, dispatch, type CliDeps } from '@/indexer/arra-indexer.ts';

describe('arra-indexer daemon dispatch', () => {
  it('says the daemon is the indexer-daemon plugin now and exits non-zero (#3141)', async () => {
    const db = new Database(':memory:');
    const err: string[] = [];
    const out: string[] = [];
    const deps: CliDeps = { db, models: {}, out: (s) => out.push(s), err: (s) => err.push(s) };

    expect(await dispatch(['daemon'], deps)).toBe(1);
    expect(out).toEqual([]);
    expect(err.join('')).toBe(DAEMON_MOVED);
    expect(DAEMON_MOVED).toContain('maw plugin install Soul-Brews-Studio/arra-indexer-daemon');
    expect(DAEMON_MOVED).toContain('"claim" setting to true');
    db.close();
  });

  it('touches no job: the queue table does not even have to exist', async () => {
    const db = new Database(':memory:'); // no indexing_jobs table: a dispatch that read the queue would throw
    const deps: CliDeps = { db, models: {}, out: () => {}, err: () => {} };
    expect(await dispatch(['daemon'], deps)).toBe(1);
    db.close();
  });
});
