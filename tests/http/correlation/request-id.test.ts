import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createCorrelationMiddleware } from '@/middleware/correlation.ts';
import { createErrorMiddleware } from '@/middleware/errors.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function app() {
  return new Elysia()
    .use(createCorrelationMiddleware())
    .use(createErrorMiddleware(() => {}))
    .get('/ok', ({ requestId, store }) => ({ requestId, storeRequestId: store.requestId }))
    .get('/boom', () => {
      throw new Error('boom');
    });
}

async function request(path: string) {
  const res = await app().handle(new Request(`http://localhost${path}`));
  const body = await res.json() as Record<string, unknown>;
  return { res, body, requestId: res.headers.get('x-request-id') ?? '' };
}

describe('request correlation ID middleware', () => {
  test('adds an X-Request-Id header and exposes it downstream', async () => {
    const { body, requestId } = await request('/ok');

    expect(requestId).toMatch(UUID_RE);
    expect(body.requestId).toBe(requestId);
    expect(body.storeRequestId).toBe(requestId);
  });

  test('takes the id a caller sends only when it is one: anything else would be printed in the log line', async () => {
    const idFor = async (id: string) => (await app().handle(new Request('http://localhost/ok', { headers: { 'x-request-id': id } }))).headers.get('x-request-id');
    for (const id of ['abcd1234', 'trace:1.2-3_4']) expect(await idFor(id)).toBe(id);
    for (const id of ['caller=a', 'x] [m6] h', 'a'.repeat(65), 'a"b']) expect(await idFor(id)).toMatch(UUID_RE);
  });

  test('generates a unique request ID for every request', async () => {
    const first = await request('/ok');
    const second = await request('/ok');

    expect(first.requestId).toMatch(UUID_RE);
    expect(second.requestId).toMatch(UUID_RE);
    expect(second.requestId).not.toBe(first.requestId);
  });

  test('propagates the request ID to structured error responses', async () => {
    const { res, body, requestId } = await request('/boom');

    expect(res.status).toBe(500);
    expect(requestId).toMatch(UUID_RE);
    expect(body).toMatchObject({
      error: 'Internal Server Error',
      code: 500,
      details: {
        message: 'boom',
        correlationId: requestId,
      },
    });
  });
});
