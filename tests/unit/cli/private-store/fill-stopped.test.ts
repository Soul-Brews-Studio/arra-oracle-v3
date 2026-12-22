// A fill that stops in the middle (#3436): what was embedded stays, the rest stays on the list, and the next run finishes it.
import { afterAll, expect, test } from 'bun:test';
import { apply, cli, names, seedNotes } from '@tests/_support/private-cli-kit.ts';
import { embedAnswer, local, stored, todo } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';

const IDS = names('relic', 40);
seedNotes('relic', IDS);
afterAll(async () => { await closeLanceStores(); await local.stop(); });

test('the embedder stops answering after the first batch', async () => {
  let calls = 0;
  local.answer = (input, request) => (++calls === 1 ? embedAnswer(input, request) : new Response(input[0], { status: 500 }));
  const { code, out } = await cli(apply('fill', 'relic'));
  expect(code).toBe(1);
  expect((await stored('relic')).length).toBe(16);
  expect(todo().length).toBe(24);
  expect(out).toContain('last error: VectorStoreUnavailable: the private embedder did not answer (500)');
  expect(out).not.toMatch(/secretwording|secretpath|secretid/);

  const status = await cli(['status', '--space', 'relic']);
  expect(status.out).toContain('on the list: 24');
  expect(status.out).toContain('last error: VectorStoreUnavailable');
});

test('the next run finishes, embeds only the rest, and the error is gone', async () => {
  local.answer = embedAnswer;
  local.asked.length = 0;
  const { code, out } = await cli(apply('fill', 'relic'));
  expect(code).toBe(0);
  expect((await stored('relic')).map((row) => row.id)).toEqual(IDS);
  expect(local.asked.length).toBe(24);
  expect(todo()).toEqual([]);
  expect(out).not.toContain('last error');
});
