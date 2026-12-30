// A private embedder that is down, slow or wrong is an error, and the error never repeats the text that was sent (#3436).
import { afterAll, afterEach, expect, test } from 'bun:test';
import { PrivateEmbedder } from '@/vector/private-embedder.ts';
import { consoleOf, errorOf, fakeEmbedder, MODEL, NO_PROXY_SET, vectorOf } from '@tests/_support/private-store-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

const undoEnv = setEnv(NO_PROXY_SET);
afterAll(undoEnv);
let stop = () => {};
afterEach(() => { stop(); stop = () => {}; });
const TEXT = 'amber-secret-sentence';

const answers: Array<[string, Parameters<typeof fakeEmbedder>[0], string]> = [
  ['500 that repeats the text', (input) => new Response(`bad input: ${input[0]}`, { status: 500 }), 'did not answer (500)'],
  ['404', () => new Response('no such model', { status: 404 }), 'did not answer (404)'],
  ['200 that is not JSON and repeats the text', (input) => new Response(input[0]!), 'did not answer (200)'],
  ['null', () => Response.json(null), 'no usable answer'],
  ['no embeddings', (input) => Response.json({ error: input[0] }), 'no usable answer'],
  ['one vector too many', (input) => Response.json({ embeddings: [...input, ''].map((text) => vectorOf(text)) }), 'no usable answer'],
  ['767 numbers', (input) => Response.json({ embeddings: input.map((text) => vectorOf(text, 767)) }), 'did not answer with 768 dimensions'],
  ['1024 numbers', (input) => Response.json({ embeddings: input.map((text) => vectorOf(text, 1024)) }), 'did not answer with 768 dimensions'],
  ['a value that is no number', (input) => Response.json({ embeddings: input.map(() => [...vectorOf('x', 767), null]) }), 'did not answer with 768 dimensions'],
  ['headers too late', async () => { await Bun.sleep(1_000); return Response.json({}); }, 'did not answer'],
  ['a body that never ends', () => new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('{"embeddings":')) })), 'did not answer'],
];

test.each(answers)('%s', async (_name, answer, reason) => {
  const local = fakeEmbedder(answer);
  stop = local.stop;
  let error!: Error;
  const printed = await consoleOf(async () => { error = await errorOf(() => new PrivateEmbedder(local.url, MODEL, 200).embed([TEXT])); });
  expect(local.asked).toEqual([TEXT]);
  expect(error.message).toContain(reason);
  expect(`${Bun.inspect(error)} ${error.stack} ${String(error.cause)} ${printed}`).not.toContain(TEXT);
});

test('down', async () => {
  const local = fakeEmbedder();
  await local.stop();
  const error = await errorOf(() => new PrivateEmbedder(local.url, MODEL, 500).embed([TEXT]));
  expect(error.message).toBe('the private embedder did not answer');
  expect(Bun.inspect(error)).not.toContain(TEXT);
});
