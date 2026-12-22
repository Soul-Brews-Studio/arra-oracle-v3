// The chain is built from the one list in src/middleware/switches.ts (design phase 1). Middleware order is
// behaviour (tenant before auth, etag after compress, the error formatter last), so the order is pinned here:
// a change to it must change this file too.
import { expect, test } from 'bun:test';
import { MIDDLEWARE } from '@/middleware/switches.ts';
import { chainGaps, wrapFetchChain } from '@/middleware/chain.ts';
import { createApp } from '@/server.ts';

const runtime = () => ({ pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
  init: async () => {}, reload: async () => {}, stop: async () => {} }) as any;

test('every name in the list has a maker, and every maker a name', () => {
  expect(chainGaps()).toEqual({ missing: [], extra: [] });
});

test('the list order: fetch layer outermost first, then the app chain', () => {
  expect(MIDDLEWARE.map((m) => m.name)).toEqual([
    'routed-path', 'timeout', 'dedup', 'api-versioned', 'tenant-fetch', 'space-create', 'db-context',
    'request-logger', 'correlation', 'tenant', 'param-decode', 'pna-preflight', 'cors', 'api-version-header', 'security-headers',
    'content-type', 'body-limit', 'api-key-auth', 'rate-limiter', 'spa', 'metrics', 'swagger', 'response-format',
    'compress', 'etag', 'api-token', 'cache-headers', 'error',
  ]);
});

test('createApp runs the hooks in list order', () => {
  const event = (createApp({ unifiedPlugins: runtime() }) as any).event;
  const names = (k: string) => event[k].map((h: any) => h.fn?.name).filter((n: string) => n && n !== 'anonymous');
  expect(names('beforeHandle')).toEqual(['tenantOnBeforeHandle', 'contentTypeOnBeforeHandle', 'authOnBeforeHandle', 'rateLimiterOnBeforeHandle', 'apiTokenOnBeforeHandle']);
  expect(names('afterHandle')).toEqual(['correlationOnAfterHandle', 'corsOnAfterHandle', 'apiVersionOnAfterHandle', 'securityHeadersOnAfterHandle',
    'contentTypeOnAfterHandle', 'responseFormatOnAfterHandle', 'compressOnAfterHandle', 'etagOnAfterHandle', 'cacheHeadersOnAfterHandle']);
  expect(names('error').at(-1)).toBe('errorsOnError');
});

test('fetch layer: switched-off wraps drop out, the required ones still run', async () => {
  const saved = process.env.ORACLE_DISABLE_MIDDLEWARE;
  process.env.ORACLE_DISABLE_MIDDLEWARE = 'timeout,dedup';
  try {
    let seen = '';
    const fetch = wrapFetchChain((r) => { seen = new URL(r.url).pathname; return new Response('ok'); });
    await fetch(new Request('http://127.0.0.1/api/v1/menu'));
    expect(seen).toBe('/api/menu'); // api-versioned rewrote it
  } finally {
    if (saved === undefined) delete process.env.ORACLE_DISABLE_MIDDLEWARE; else process.env.ORACLE_DISABLE_MIDDLEWARE = saved;
  }
});
