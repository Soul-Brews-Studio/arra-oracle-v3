// A said_at with a time and offset is kept as before (#3432): a moment, in milliseconds on the row.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { parse, remember, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('a timestamp is stored as the same moment', async () => {
  const answer = parse(await remember({ text: 'the cassowary is shy', said_by: 'ann', said_at: '2026-12-22T12:47:00+07:00' }));
  expect(row(answer.id).said_at).toBe(Date.parse('2026-12-22T05:47:00Z'));
  expect(answer.said_at).toBe('2026-12-22T05:47:00.000Z');
  expect(fs.readFileSync(answer.file, 'utf-8')).toMatch(/^said_at: 2026-12-22T05:47:00.000Z$/m);
});
