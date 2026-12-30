import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { parseArgs } from '../../benchmarks/embedder-compare.ts';

describe('embedder-compare arguments', () => {
  test('name=url pairs and the defaults (N 1000, 100 queries, seed 42)', () => {
    const o = parseArgs(['a=http://127.0.0.1:1/x/', 'b=http://127.0.0.1:2'], {});
    expect(o.services).toEqual([{ name: 'a', url: 'http://127.0.0.1:1/x' }, { name: 'b', url: 'http://127.0.0.1:2' }]);
    expect([o.n, o.queries, o.seed]).toEqual([1000, 100, 42]);
    expect(o.db).toBe(join(process.env.ORACLE_DATA_DIR!, 'oracle.db')); // the data dir of this process, a temp one in a test
  });
  test('ORACLE_DB_PATH picks the database, --db wins, and queries never exceed N', () => {
    expect(parseArgs(['a=http://x'], { ORACLE_DB_PATH: '/tmp/a.db' }).db).toBe('/tmp/a.db');
    const o = parseArgs(['a=http://x', '--db', '/tmp/b.db', '--n', '50', '--seed', '9'], { ORACLE_DB_PATH: '/tmp/a.db' });
    expect([o.db, o.n, o.queries, o.seed]).toEqual(['/tmp/b.db', 50, 50, 9]);
  });
  test('no service, a bad pair or a bad number is an error', () => {
    expect(() => parseArgs([], {})).toThrow(/usage/);
    expect(() => parseArgs(['nourl'], {})).toThrow(/name=url/);
    expect(() => parseArgs(['a=http://x', '--n', '0'], {})).toThrow(/--n/);
  });
});
