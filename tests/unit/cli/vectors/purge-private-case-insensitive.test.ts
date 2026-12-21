// #3383: purge-private counts a 'RELIC' document as private when the space is 'relic'.
import { afterEach, expect, test } from 'bun:test';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { world } from './purge-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('a case-variant tenant row is found by a dry run', async () => {
  const w = world();
  w.db.prepare("UPDATE oracle_documents SET tenant_id = 'RELIC' WHERE id = 'r2'").run();
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: false });
  expect(report.models[0].main).toBe(2);
});
