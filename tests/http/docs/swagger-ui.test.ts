/** The API docs page of a running server: everything it needs comes from that server, under the page policy. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { join } from 'node:path';
import { startServer, type StartedServer } from '@tests/_support/started-server.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

let server: StartedServer;
const get = (path: string, init?: RequestInit) => fetch(server.baseUrl + path, init);
beforeAll(async () => {
  const dir = tempDir('docs-page-');
  server = await startServer({ timeoutMs: 45_000, env: { HOME: join(dir, 'home'), ORACLE_DATA_DIR: join(dir, 'data'), ORACLE_REPO_ROOT: join(dir, 'repo'), ARRA_API_TOKEN: 'test-token', ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0' } });
}, 50_000);
afterAll(() => server?.stop());

test('the short addresses lead to the page and the spec', async () => {
  for (const [from, to] of [['/api/docs', '/api/v1/docs'], ['/swagger', '/api/docs']]) {
    const answer = await get(from!, { redirect: 'manual' });
    expect([answer.status, new URL(answer.headers.get('location')!, server.baseUrl).pathname]).toEqual([308, to]);
  }
  expect((await get('/swagger')).url).toBe(`${server.baseUrl}/api/v1/docs`);
  const spec = await (await get('/api/v1/docs/json')).json();
  expect(spec.openapi).toBe('3.0.3');
  expect(spec.paths['/api/health'].get.summary).toBeDefined();
  expect(spec.paths['/api/health'].get.responses['200'].content['application/json'].example).toBeDefined();
  expect(Object.keys(spec.paths).filter((path) => path.startsWith('/api/docs'))).toEqual([]);
});

test('the page: the policy, no script in it, and every address on it is answered by this server', async () => {
  for (const path of ['/api/v1/docs', '/api/v1/docs/', '/api/v1/docs?url=https://zz.test/a.json&configUrl=https://zz.test/b.json']) {
    const answer = await get(path);
    const html = await answer.text();
    expect(answer.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(answer.headers.get('content-security-policy')).toBe("script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; connect-src 'self'");
    expect(html).not.toMatch(/<script(?![^>]*\ssrc=)|\son\w+=|https?:|zz\.test/i);
    const found = [...html.matchAll(/\s(?:src|href)="(?!data:,")([^"]*)"/g)].map((m) => new URL(m[1]!, answer.url));
    expect(found).toHaveLength(4);
    for (const url of found) {
      const file = await fetch(url);
      const type = url.pathname.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8';
      expect([url.origin, url.pathname, file.status, file.headers.get('content-type'), file.headers.get('x-content-type-options')]).toEqual([server.baseUrl, url.pathname, 200, type, 'nosniff']);
      expect((await file.text()).length).toBeGreaterThan(100);
    }
  }
});

test('what starts Swagger UI: this server\'s spec, no address from the page\'s own, no validator', async () => {
  const code = await (await get('/api/v1/docs/start.js')).text();
  let options: Record<string, unknown> = {};
  new Function('window', 'SwaggerUIBundle', code)({}, (o: Record<string, unknown>) => { options = o; });
  expect(options).toEqual({ url: '/api/v1/docs/json', dom_id: '#swagger-ui', queryConfigEnabled: false, validatorUrl: null, persistAuthorization: true });
});

test('with gzip, without it, and HEAD: the same file', async () => {
  for (const name of ['swagger-ui.js', 'swagger-ui.css']) {
    const path = `/api/v1/docs/${name}`;
    const zipped = await get(path, { headers: { 'accept-encoding': 'gzip' }, decompress: false } as RequestInit);
    const plain = await get(path, { headers: { 'accept-encoding': 'identity' } });
    expect([zipped.headers.get('content-encoding'), plain.headers.get('content-encoding')]).toEqual(['gzip', null]);
    for (const answer of [zipped, plain]) expect([answer.status, answer.headers.get('vary')?.includes('Accept-Encoding')]).toEqual([200, true]);
    const bytes = await plain.bytes();
    expect(Bun.gunzipSync(await zipped.bytes())).toEqual(bytes);
    const head = await get(path, { method: 'HEAD', headers: { 'accept-encoding': 'identity' } });
    expect([head.status, head.headers.get('content-type'), head.headers.get('x-content-type-options'), (await head.bytes()).length]).toEqual([200, plain.headers.get('content-type'), 'nosniff', 0]);
  }
  expect((await get('/api/v1/docs', { method: 'HEAD' })).status).toBe(200);
});

test('no other name is a file', async () => {
  for (const name of ['SOURCE.json', 'swagger-ui.js.map', 'swagger-ui.css.map', '..%2fdocs-page.ts', 'constructor']) expect((await get(`/api/v1/docs/${name}`)).status).toBe(404);
});

test('switched off (ORACLE_DISABLE_MIDDLEWARE=swagger): neither the page nor a file of it', async () => {
  const dir = tempDir('docs-page-off-');
  const off = await startServer({ timeoutMs: 45_000, env: { HOME: join(dir, 'home'), ORACLE_DATA_DIR: join(dir, 'data'), ORACLE_REPO_ROOT: join(dir, 'repo'), ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0', ORACLE_DISABLE_MIDDLEWARE: 'swagger' } });
  try {
    for (const name of ['', '/', '/swagger-ui.js', '/swagger-ui.css', '/start.js', '/page.css']) {
      const path = `/api/v1/docs${name}`;
      expect([path, (await get(path)).status, (await fetch(off.baseUrl + path)).status]).toEqual([path, 200, 404]); // the server above has it on
    }
  } finally { await off.stop(); }
}, 50_000);
