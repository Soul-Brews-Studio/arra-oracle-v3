import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import { tierHarness } from '@tests/http/tiers/_harness.ts';
import { fieldsOf, rowOf } from './_index.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let handleLearn: typeof import('@/tools/learn.ts').handleLearn;
let ctx: any;
let savedEnqueue: string | undefined;
beforeAll(async () => {
  h = await tierHarness('ct-learn');
  savedEnqueue = process.env.ORACLE_INDEXER_ENQUEUE;
  process.env.ORACLE_INDEXER_ENQUEUE = '1'; // queue the embedding instead of calling a model
  handleLearn = (await import('@/tools/learn.ts')).handleLearn;
  ctx = { db: h.dbMod.db, sqlite: h.sqlite, repoRoot: h.vault, vectorStore: null, vectorStatus: 'unknown', version: 'test' };
});
afterAll(() => {
  if (savedEnqueue === undefined) delete process.env.ORACLE_INDEXER_ENQUEUE; else process.env.ORACLE_INDEXER_ENQUEUE = savedEnqueue;
  h.restore();
});

const run = async (input: Record<string, unknown>) => {
  const res = await handleLearn(ctx, { pattern: `a decision ${Math.random()}`, ...input } as never);
  return { res, body: JSON.parse(res.content[0].text) as Record<string, any> };
};

test('oracle_learn with type, fields and provenance writes them to the note frontmatter (the file) and to the row', async () => {
  const { body } = await run({ type: 'decision', said_by: 'nat', posted_by: 'boy', room: 'general', said_at: '2026-12-01', fields: { decided_by: ['nat', 'boy'], status: 'accepted' } });
  expect(body.success).toBe(true);
  const text = readFileSync(body.file, 'utf8');
  expect(text).toContain('type: decision');
  expect(text).toContain('said_by: nat');
  expect(text).toContain('posted_by: boy');
  expect(text).toContain('room: general');
  expect(text).toContain('said_at: 2026-12-01\n'); // a date stays a date (#3432)
  expect(text).toContain('decided_by: [nat, boy]');
  expect(text).toContain('status: accepted');
  expect(text).toContain('ingested_by: oracle_learn');
  expect(rowOf(h, body.id)).toMatchObject({ type: 'decision', said_by: 'nat', posted_by: 'boy', room: 'general', said_at: '2026-12-01', source_kind: 'file', machine: os.hostname().split('.')[0], created_by: 'oracle_learn', tier: 'resonance' });
  expect(fieldsOf(h, body.id).map((f) => `${f.field}.${f.delta}=${f.value_text}`)).toEqual(['decided_by.0=nat', 'decided_by.1=boy', 'status.0=accepted']);
});

test('the note round-trips: parsing the file the tool wrote gives the same node hint the row has', async () => {
  const { body } = await run({ type: 'decision', said_by: 'nat', fields: { decided_by: ['nat'], status: 'proposed' } });
  const { extractNodeHint } = await import('@/content-types/node.ts');
  expect(extractNodeHint(readFileSync(body.file, 'utf8'), 'decision')).toMatchObject({ said_by: 'nat', ingested_by: 'oracle_learn', fields: { decided_by: '[nat]', status: 'proposed' }, missing: 0 });
});

test('an unknown type, a missing required field, a bad value or an unknown field is refused and nothing is written', async () => {
  const before = (h.sqlite.prepare('SELECT COUNT(*) n FROM oracle_documents').get() as { n: number }).n;
  const cases: Array<[Record<string, unknown>, RegExp]> = [
    [{ type: 'nope' }, /unknown type "nope"/],
    [{ type: 'decision', fields: { decided_by: ['nat'] } }, /field "status" is required/],
    [{ type: 'decision', fields: { decided_by: ['nat'], status: 'maybe' } }, /field "status": "maybe" is not in vocabulary/],
    [{ type: 'decision', fields: { decided_by: ['nat'], status: 'accepted', other: 1 } }, /has no field "other"/],
    [{ said_at: 'yesterday-ish' }, /said_at is not a date/],
  ];
  for (const [input, error] of cases) {
    const { res, body } = await run(input);
    expect(res.isError).toBe(true);
    expect(body.error).toMatch(error);
  }
  expect((h.sqlite.prepare('SELECT COUNT(*) n FROM oracle_documents').get() as { n: number }).n).toBe(before);
});

test('with no type or provenance oracle_learn behaves as before: learning, provenance null, no node_field', async () => {
  const { body } = await run({});
  expect(rowOf(h, body.id)).toMatchObject({ type: 'learning', said_by: null, said_at: null, room: null, source_kind: 'file' });
  expect(fieldsOf(h, body.id)).toEqual([]);
});
