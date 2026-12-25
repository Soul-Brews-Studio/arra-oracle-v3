/** Every HTML answer of the Studio middleware carries the page policy, however the address spells the file. */
import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { createSpaMiddleware } from '@/middleware/spa.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const HTML = '<!doctype html><head></head><script>1</script><div id="root"></div>';
const distDir = tempDir('page-policy-names-');
mkdirSync(join(distDir, 'docs'));
writeFileSync(join(distDir, 'index.html'), HTML);
for (const name of ['INDEX.HTML', 'Index.html', 'docs/index.html', 'docs/Other.HTML']) if (!existsSync(join(distDir, name))) writeFileSync(join(distDir, name), HTML); // one file on a disk that ignores case, its own file elsewhere
const app = new Elysia().use(createSpaMiddleware({ distDir, env: { ARRA_PLUGIN_SCRIPT_ORIGINS: 'https://oracle.example' } })).get('*', () => ({ json: true }));

test.each(['/INDEX.HTML', '/Index.html', '/index.html', '/index%2ehtml', '/%49NDEX.html', '/docs/index.html', '/docs/INDEX.html', '/docs/Other.HTML', '/docs/../INDEX.HTML', '/plugins/..%2fINDEX.HTML', '/plugins/..%2f%69ndex.html', '/'])('%s', async (path) => {
  for (const accept of ['text/html', '*/*']) {
    const res = await app.handle(new Request(`http://local${path}?host=https://a.example`, { headers: { accept } }));
    const body = await res.text();
    if (accept === '*/*' && body === '{"json":true}') continue; // not a page: the routes answered
    if (path.startsWith('/plugins/') && body === '{"json":true}') continue;
    expect([accept, res.headers.get('content-type'), body.includes('arra-script-origins')]).toEqual([accept, 'text/html; charset=utf-8', true]);
    expect(res.headers.get('content-security-policy')).toMatch(/^script-src 'self' 'wasm-unsafe-eval' 'sha256-.* https:\/\/oracle\.example; /);
  }
});
