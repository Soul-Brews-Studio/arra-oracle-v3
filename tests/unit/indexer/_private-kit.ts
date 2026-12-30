/** Shared by the #3383 private-space tests: ORACLE_PRIVATE_SPACES=relic for the test, a temp data dir, two seeded documents. */
import { afterEach, beforeEach } from 'bun:test';
import { makeHarness, openDb, restoreHarness, type Harness } from '@tests/indexer/queue/support/harness.ts';

export const MODELS = { a: { collection: 'ca' }, b: { collection: 'cb' } };
const saved = process.env.ORACLE_PRIVATE_SPACES;

/** Call at the top of a test file: opens a temp db with `pub1` (default space) and `priv1` (relic) before each test. */
export function usePrivateKit(name: string) {
  const kit = {} as { h: Harness; db: ReturnType<typeof openDb>['db']; sqlite: ReturnType<typeof openDb>['sqlite'] };
  beforeEach(() => {
    process.env.ORACLE_PRIVATE_SPACES = 'relic';
    kit.h = makeHarness(name);
    Object.assign(kit, openDb(kit.h));
    for (const [id, tenant] of [['pub1', 'default'], ['priv1', 'relic']]) {
      kit.sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at)
        VALUES (?, ?, 'learning', ?, '[]', 1, 1, 1)`).run(id, tenant, `ψ/${id}.md`);
    }
  });
  afterEach(() => {
    kit.sqlite.close();
    restoreHarness();
    if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved;
  });
  return kit;
}

export const jobCount = (sqlite: { query: (s: string) => { get: () => unknown } }, where = '1=1') =>
  (sqlite.query(`SELECT COUNT(*) AS n FROM indexing_jobs WHERE ${where}`).get() as { n: number }).n;
