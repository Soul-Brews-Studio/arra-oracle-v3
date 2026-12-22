/** The policy Studio's page is sent with names where script may come from, on every way Studio is served. */
import { expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { LOCAL_SCRIPT, pagePolicy, pluginScriptOrigins } from '@/middleware/page-policy.ts';
import { createSpaMiddleware } from '@/middleware/spa.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import worker from '../../../deploy/studio/worker.ts';

const ROOT = join(import.meta.dir, '..', '..', '..');
const HTML = await Bun.file(join(ROOT, 'frontend/index.html')).text();
const directive = (policy: string | null, name: string) => (policy ?? '').split('; ').find((d) => d.startsWith(`${name} `))?.split(' ').slice(1) ?? [];
const HASH = /^'sha256-[A-Za-z0-9+/]{43}='$/;

async function served(env: Record<string, string>) {
  const distDir = tempDir('page-policy-');
  mkdirSync(join(distDir, 'assets'));
  writeFileSync(join(distDir, 'index.html'), HTML);
  const app = new Elysia().use(createSpaMiddleware({ distDir, env }));
  const res = await app.handle(new Request('http://local/plugins/tea?host=https://oracle.example', { headers: { accept: 'text/html' } }));
  return { policy: res.headers.get('content-security-policy'), html: await res.text() };
}

test('served by arra: Studio\'s own origin and the two inline scripts, nothing else, whatever the address says', async () => {
  const { policy, html } = await served({});
  const script = directive(policy, 'script-src');
  expect(script.slice(0, 2)).toEqual(["'self'", "'wasm-unsafe-eval'"]);
  expect(script.slice(2).map((s) => HASH.test(s))).toEqual([true, true]);
  expect(html).toBe(HTML);
  expect(directive(policy, 'object-src')).toEqual(["'none'"]);
  expect(directive(policy, 'base-uri')).toEqual(["'self'"]);
  expect(directive(policy, 'frame-ancestors')).toEqual(["'self'"]);
});

test('the origins the owner lists are in the policy, and the page is told the same list', async () => {
  const { policy, html } = await served({ ARRA_PLUGIN_SCRIPT_ORIGINS: 'https://oracle.example/, http://10.0.0.9:47778' });
  expect(directive(policy, 'script-src').slice(-2)).toEqual(['https://oracle.example', 'http://10.0.0.9:47778']);
  expect(html).toContain('<head><meta name="arra-script-origins" content="https://oracle.example http://10.0.0.9:47778">');
});

test('a wildcard, another scheme, or text that would end the directive is not an origin', () => {
  expect(pluginScriptOrigins(undefined)).toEqual([]);
  expect(pluginScriptOrigins("*, https://*.example, https:, data:, blob:https://a.example/x, 'unsafe-inline', https://a.example;script-src, https://a.example'x, https://[::1]:8, https://b.example/x, https://b.example")).toEqual(['https://b.example']);
});

test('the hosted Studio: the same policy, with the arra on the visitor\'s own computer', async () => {
  const env = { ASSETS: { fetch: async (r: Request) => (r.url.endsWith('.js') ? new Response('1', { headers: { 'content-type': 'text/javascript' } }) : new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8', etag: '"x"' } })) } };
  const page = await worker.fetch(new Request('https://studio.buildwithoracle.com/plugins'), env);
  expect(page.headers.get('content-security-policy')).toBe(pagePolicy(HTML, LOCAL_SCRIPT));
  expect(directive(page.headers.get('content-security-policy'), 'script-src').slice(-2)).toEqual(['http://localhost:*', 'http://127.0.0.1:*']);
  expect([page.headers.get('cache-control'), page.headers.get('etag')]).toEqual(['no-cache', null]);
  expect(await page.text()).toBe(HTML);
  expect((await worker.fetch(new Request('https://studio.buildwithoracle.com/assets/a-12345678.js'), env)).headers.get('content-security-policy')).toBeNull();
});

test('Vercel sends the policy of today\'s index.html', async () => {
  const { headers } = await Bun.file(join(ROOT, 'vercel.json')).json() as { headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }> };
  expect(headers.find((h) => h.source === '/(.*)')?.headers).toEqual([{ key: 'Content-Security-Policy', value: pagePolicy(HTML) }]);
});
