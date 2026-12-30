// said_at left out (#3432): the server fills its local date, and the answer says so.
import { afterAll, expect, test } from 'bun:test';
import { parse, remember, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';
import { dateSlug } from '@/learn/markdown.ts';

afterAll(restoreEnv);

test('the filled date is on the row and in the answer', async () => {
  const before = dateSlug(new Date());
  const answer = parse(await remember({ text: 'the tawny frogmouth sits still', said_by: 'ann' }));
  expect([before, dateSlug(new Date())]).toContain(row(answer.id).said_at);
  expect(answer.said_at).toBe(row(answer.id).said_at);
  expect(answer.note).toContain('said_at was not given');
});
