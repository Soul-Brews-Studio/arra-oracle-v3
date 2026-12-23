/** The API docs page in a real browser, under its policy: it draws the spec of its server and asks no other host. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { startServer, type StartedServer } from '../_support/started-server.ts';

const dir = mkdtempSync(join(tmpdir(), 'docs-page-'));
let server: StartedServer;
test.beforeAll(async () => { server = await startServer({ timeoutMs: 45_000, env: { HOME: join(dir, 'home'), ORACLE_DATA_DIR: join(dir, 'data'), ORACLE_REPO_ROOT: dir, ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0' } }); });
test.afterAll(async () => { await server?.stop(); rmSync(dir, { recursive: true }); });

test('opens under the policy, also with another spec in the address, and a request can be tried', async ({ page }) => {
  const wrong: string[] = [];
  const hosts = new Set<string>();
  page.on('console', (message) => { if (message.type() === 'error') wrong.push(message.text()); });
  page.on('pageerror', (error) => wrong.push(error.message));
  page.on('request', (request) => { if (!/^(data|blob):/.test(request.url())) hosts.add(new URL(request.url()).origin); });
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error(`refused: ${e.effectiveDirective} ${e.blockedURI}`)));
  for (const query of ['', '?url=https://zz.test/a.json&configUrl=https://zz.test/b.json&urls.primaryName=zz']) {
    await page.goto(`${server.baseUrl}/api/v1/docs${query}`);
    await expect(page.getByRole('heading', { name: /Arra Oracle API/ })).toBeVisible();
    await expect(page.locator('.opblock').first()).toBeVisible();
  }
  await page.route(/\/api\/.*health$/, (route) => route.fulfill({ json: { status: 'ok' } }));
  const health = page.locator('.opblock-get', { has: page.locator('[data-path$="health"]') }).first();
  // Only the operations near the visible part are in the page: scroll until this one is.
  await expect(async () => { await page.mouse.wheel(0, 500); expect(await health.count()).toBe(1); }).toPass({ intervals: [100], timeout: 20_000 });
  await health.locator('.opblock-summary').click();
  await health.getByRole('button', { name: 'Try it out' }).click();
  const [asked] = await Promise.all([page.waitForRequest(/\/api\/.*health$/), health.getByRole('button', { name: 'Execute' }).click()]);
  expect(new URL(asked.url()).origin).toBe(server.baseUrl);
  await expect(health.locator('.live-responses-table')).toBeVisible();
  expect([wrong, [...hosts]]).toEqual([[], [server.baseUrl]]);
});
