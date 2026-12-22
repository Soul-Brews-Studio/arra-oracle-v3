// LOG_FORMAT=json prints the request headers: a header that holds a URL is printed without its query string (#3456).
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { consoleOf } from '@tests/_support/console-capture.ts';
import { createRequestLoggingMiddleware } from '@/middleware/request-logger.ts';

test('the page a question was asked from is logged, the question is not', async () => {
  const app = new Elysia().use(createRequestLoggingMiddleware({ logFormat: 'json' })).get('/x', () => 'ok').listen(0);
  try {
    const printed = await consoleOf(async () => {
      await (await fetch(`http://localhost:${app.server!.port}/x?q=marshmallow`, { headers: { referer: 'http://localhost/search?q=marshmallow', 'x-original-url': '/search?q=marshmallow' } })).text();
      await Bun.sleep(20);
    });
    expect(printed).toContain('"referer":"http://localhost/search"');
    expect(printed).not.toContain('marshmallow');
  } finally { await app.stop(true); }
});
