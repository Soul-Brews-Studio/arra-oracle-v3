// LOG_FORMAT=json prints the request headers: a header that holds a URL is printed without its query string (#3456).
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { consoleOf } from '@tests/_support/console-capture.ts';
import { createRequestLogger } from '@/middleware/logger.ts';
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

test('no header that opens something is printed, by either JSON log', async () => {
  const names = ['authorization', 'x-oracle-tenant-token', 'x-oracle-token', 'x-api-key', 'cookie'];
  const headers = Object.fromEntries(names.map((name) => [name, 'tangerine']));
  const app = new Elysia().use(createRequestLoggingMiddleware({ logFormat: 'json' })).get('/x', () => 'ok').listen(0);
  const older = createRequestLogger({ logFormat: 'json' }), request = new Request('http://localhost/x', { headers }), set = { headers: {} };
  try {
    const printed = [
      await consoleOf(async () => { await (await fetch(`http://localhost:${app.server!.port}/x`, { headers })).text(); await Bun.sleep(20); }),
      await consoleOf(async () => { older.onRequest({ request, set } as never); older.onAfterResponse({ request, set, responseValue: 'ok' } as never); }),
    ];
    for (const lines of printed) {
      for (const name of names) expect(lines).toContain(`"${name}":"`);
      expect(lines).not.toContain('tangerine');
    }
  } finally { await app.stop(true); }
});
