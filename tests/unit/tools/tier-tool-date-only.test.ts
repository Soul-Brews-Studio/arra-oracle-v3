// A date with no time stays a date (#3432): frontmatter, row, oracle_read, provenance and the answer.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { ctx, parse, remember, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';
import { handleRead } from '@/tools/read.ts';
import { provenanceOf } from '@/content-types/api.ts';

afterAll(restoreEnv);

test('2026-12-22 in, 2026-12-22 out', async () => {
  const answer = parse(await remember({ text: 'the koala sleeps a lot', said_by: 'ann', said_at: '2026-12-22' }));
  expect(answer.said_at).toBe('2026-12-22');
  expect(answer.note).toBeUndefined();
  expect(fs.readFileSync(answer.file, 'utf-8')).toMatch(/^said_at: 2026-12-22$/m);
  expect(row(answer.id).said_at).toBe('2026-12-22');
  expect(parse(await handleRead(ctx, { id: answer.id })).content).toMatch(/^said_at: 2026-12-22$/m);
  expect(provenanceOf(ctx.sqlite, answer.id)!.provenance.said_at).toBe('2026-12-22');
});
