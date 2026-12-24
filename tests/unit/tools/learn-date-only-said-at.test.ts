// oracle_learn keeps a date with no time as a date too (#3432).
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { ctx, parse, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';
import { handleLearn } from '@/tools/learn.ts';
import { handleRead } from '@/tools/read.ts';

afterAll(restoreEnv);

test('2026-12-22 in, 2026-12-22 out', async () => {
  const { id, file } = parse(await handleLearn(ctx, { pattern: 'the emu cannot fly', said_at: '2026-12-22' }));
  expect(fs.readFileSync(file, 'utf-8')).toMatch(/^said_at: 2026-12-22$/m);
  expect(row(id).said_at).toBe('2026-12-22');
  expect(parse(await handleRead(ctx, { id })).content).toMatch(/^said_at: 2026-12-22$/m);
});
