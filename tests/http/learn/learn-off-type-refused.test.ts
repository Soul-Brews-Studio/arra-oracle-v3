import { afterAll, beforeAll, expect, test } from 'bun:test';
import { tierHarness } from '../tiers/_harness.ts';
import { loadRegistry } from '@/content-types/registry.ts';
import { ownerType } from '@tests/unit/content-types/_kit.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let handleLearn: typeof import('@/tools/learn.ts').handleLearn;
let ctx: any;
let savedEnqueue: string | undefined;
beforeAll(async () => {
  h = await tierHarness('ct-learn-off');
  savedEnqueue = process.env.ORACLE_INDEXER_ENQUEUE;
  process.env.ORACLE_INDEXER_ENQUEUE = '1';
  handleLearn = (await import('@/tools/learn.ts')).handleLearn;
  ctx = { db: h.dbMod.db, sqlite: h.sqlite, repoRoot: h.vault, vectorStore: null, vectorStatus: 'unknown', version: 'test' };
});
afterAll(() => { if (savedEnqueue === undefined) delete process.env.ORACLE_INDEXER_ENQUEUE; else process.env.ORACLE_INDEXER_ENQUEUE = savedEnqueue; h.restore(); });

test('oracle_learn with a switched-off type is refused: "content type <key> is switched off"', async () => {
  ownerType(h.root, 'organisation', { key: 'organisation', extends: 'memory', enabled: false });
  loadRegistry({ fresh: true }); // the folder is re-read at most once a second; a PUT refreshes it itself
  const res = await handleLearn(ctx, { pattern: 'Acme is a client', type: 'organisation' } as never);
  expect(res.isError).toBe(true);
  expect(JSON.parse(res.content[0].text)).toMatchObject({ success: false, error: 'content type organisation is switched off' });
  ownerType(h.root, 'organisation', { key: 'organisation', extends: 'memory', enabled: true });
  loadRegistry({ fresh: true });
  const ok = await handleLearn(ctx, { pattern: 'Acme is a client again', type: 'organisation' } as never);
  expect(JSON.parse(ok.content[0].text)).toMatchObject({ success: true });
});
