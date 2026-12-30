// A failing call can be matched to its log lines (#3456): the id in the response headers is the id on the error line and on the
// request line, also when the caller sent none. The path on the request line names a note by its hash.
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { consoleOf } from '@tests/_support/console-capture.ts';
import { useMiddlewareChain, wrapFetchChain } from '@/middleware/chain.ts';
import { createApiVersionedFetch } from '@/middleware/api-version.ts';
import { requestIdFor } from '@/middleware/correlation.ts';
import { createRequestTimeoutFetch } from '@/middleware/timeout.ts';
import { noteRef } from '@/util/log-text.ts';

const app = useMiddlewareChain(new Elysia()).get('/api/doc/:id', () => { throw new Error('marshmallow'); }).listen(0);
const server = wrapFetchChain((request) => app.fetch(request));

test.each(['/api/doc/learning_quillwort', '/api/v1/doc/learning_quillwort'])('%s', async (path) => {
  const front = Bun.serve({ port: 0, fetch: server });
  try {
    let res!: Response;
    const printed = await consoleOf(async () => {
      res = await fetch(`http://localhost:${front.port}${path}`);
      await res.text();
      await Bun.sleep(50);
    });
    expect(res.status).toBe(500);
    const id = res.headers.get('x-request-id')!;
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers.get('x-correlation-id')).toBe(id);
    expect(printed).toContain(`[HTTP:${id}] 500`);
    expect(printed).toContain(`/doc/${noteRef('learning_quillwort')} 500`);
    expect(printed).toContain(`[${id.slice(0, 8)}]`);
    for (const word of ['quillwort', 'marshmallow']) expect(printed).not.toContain(word);
  } finally { await front.stop(true); }
});

test('a call that times out: the id in the answer is the id the server works under', async () => {
  let inside = '';
  const slow = createRequestTimeoutFetch(createApiVersionedFetch(async (request) => { inside = requestIdFor(request); await Bun.sleep(80); return new Response('late'); }), 10);
  const res = await slow(new Request('http://local/api/v1/doc/a'));
  expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  expect(inside).toBe(res.headers.get('x-request-id')!);
});
