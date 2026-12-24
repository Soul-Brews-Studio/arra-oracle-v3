// A 5xx line on the console (#3456) names the request, the status and the place, never the words the error quotes.
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { consoleOf } from '@tests/_support/console-capture.ts';
import { createErrorMiddleware } from '@/middleware/errors.ts';

test('an unexpected error that quotes its input', async () => {
  const app = new Elysia().use(createErrorMiddleware()).post('/x', ({ body }) => { throw new Error(`cannot store ${JSON.stringify(body)}`); });
  let status = 0;
  const printed = await consoleOf(async () => {
    status = (await app.handle(new Request('http://local/x', { method: 'POST', headers: { 'content-type': 'application/json', 'X-Request-Id': 'req-1' }, body: '{"text":"marshmallow"}' }))).status;
  });
  expect(status).toBe(500);
  expect(printed).toContain('[HTTP:req-1] 500');
  expect(printed).not.toContain('marshmallow');
});
