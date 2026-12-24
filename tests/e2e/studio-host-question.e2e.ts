/**
 * Studio, built and served by a real arra, in a real browser: it asks before it talks to another server, runs plugin pages
 * only from the server that serves it, and the browser refuses script from elsewhere. The other server is this one's answers
 * on another origin, with its own script and a note of every request it gets.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import worker from '../../deploy/studio/worker.ts';
import { REPO_ROOT, startServer, type StartedServer } from '../_support/started-server.ts';

const dir = mkdtempSync(join(tmpdir(), 'studio-host-'));
const dist = join(dir, 'dist');
const asked: Array<{ path: string; token: string | null }> = [];
const pageModule = (who: string) => `import React from 'react';
window.ranFrom = '${who}';
export default { name: 'tea', Page: () => React.createElement('p', { id: 'tea' }, 'tea from ${who}') };`;
let home: StartedServer;
let listing: StartedServer;
let other: Bun.Server<undefined>;
let otherUrl = '';

function arra(name: string, env: Record<string, string> = {}): Promise<StartedServer> {
  const root = join(dir, name);
  const plugin = join(root, 'home/.arra/plugins/tea');
  mkdirSync(plugin, { recursive: true });
  writeFileSync(join(plugin, 'plugin.json'), JSON.stringify({ name: 'tea', version: '1.0.0', entry: './index.ts', enabled: true, pages: [{ path: '/tea', bundle: 'tea.mjs' }] }));
  writeFileSync(join(plugin, 'index.ts'), 'export default {};\n');
  writeFileSync(join(plugin, 'tea.mjs'), pageModule('home'));
  return startServer({ timeoutMs: 45_000, env: { HOME: join(root, 'home'), ORACLE_DATA_DIR: join(root, 'data'), ORACLE_REPO_ROOT: root, ORACLE_FRONTEND_DIST: dist, ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0', ...env } });
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const build = Bun.spawnSync(['bunx', '--bun', 'vite', 'build', '--outDir', dist], { cwd: join(REPO_ROOT, 'frontend'), stdout: 'pipe', stderr: 'pipe' });
  expect(build.exitCode, build.stderr.toString()).toBe(0);
  home = await arra('home');
  other = Bun.serve({
    port: 0, hostname: '127.0.0.1',
    async fetch(request) {
      const url = new URL(request.url);
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': request.headers.get('access-control-request-headers') ?? '*', 'access-control-allow-methods': '*' };
      if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
      asked.push({ path: url.pathname, token: request.headers.get('x-oracle-tenant-token') });
      if (url.pathname.endsWith('.mjs')) return new Response(pageModule('other'), { headers: { ...cors, 'content-type': 'text/javascript' } });
      if (url.pathname.endsWith('/arra/spaces')) return Response.json({ error: 'refused' }, { status: 403, headers: cors });
      const answer = await fetch(home.baseUrl + url.pathname + url.search, { headers: { accept: 'application/json' } });
      return new Response(await answer.arrayBuffer(), { status: answer.status, headers: { ...cors, 'content-type': answer.headers.get('content-type') ?? 'application/json' } });
    },
  });
  otherUrl = `http://127.0.0.1:${other.port}`;
  listing = await arra('listing', { ARRA_PLUGIN_SCRIPT_ORIGINS: otherUrl });
});
test.afterAll(async () => { await home?.stop(); await listing?.stop(); await other?.stop(true); rmSync(dir, { recursive: true }); });
test.beforeEach(() => { asked.length = 0; });

const ranFrom = (page: Page) => page.evaluate(() => (window as { ranFrom?: string }).ranFrom ?? null);
const question = (page: Page) => page.getByRole('dialog', { name: 'Talk to another server?' });

test('Studio starts under its policy, with nothing refused, and runs a plugin page of its own server', async ({ page }) => {
  const refused: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) refused.push(m.text()); });
  const answer = await page.goto(`${home.baseUrl}/tea`);
  expect(answer?.headers()['content-security-policy']).toContain("script-src 'self'");
  await expect(page.locator('#tea')).toHaveText('tea from home');
  await expect(question(page)).toHaveCount(0);
  expect(refused).toEqual([]);
});

test('a link names another server: Studio shows it, staying is the default, and that server gets no request', async ({ page }) => {
  await page.goto(`${home.baseUrl}/tea?host=${encodeURIComponent(otherUrl)}`);
  await expect(question(page).locator('[data-asked-host]')).toHaveText(otherUrl);
  await expect(question(page).getByRole('button', { name: /^Stay with/ })).toBeFocused();
  await expect(page.locator('#tea')).toHaveText('tea from home');
  expect(page.url()).toBe(`${home.baseUrl}/tea`);
  await page.keyboard.press('Enter');
  await expect(question(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#tea')).toHaveText('tea from home');
  await expect(question(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('an address that is not confirmed: not used, asked about, Escape removes it, and no request carries a token', async ({ page }) => {
  await page.goto(`${home.baseUrl}/api/health`);
  await page.evaluate((host) => { localStorage.setItem('oracle-studio-host', host); localStorage.setItem('arra-tenant-token', 'home-token'); }, otherUrl);
  const tokens: Array<string | undefined> = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) tokens.push(r.headers()['x-oracle-tenant-token']); });
  await page.goto(`${home.baseUrl}/tea`);
  await expect(question(page).locator('[data-asked-host]')).toHaveText(otherUrl);
  await expect(question(page).locator('[data-removed]')).toContainText('the space token');
  await expect(page.locator('#tea')).toHaveText('tea from home');
  await page.keyboard.press('Escape');
  await expect(question(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('oracle-studio-host') ?? localStorage.getItem('arra-server'))).toBeNull();
  expect(tokens.length).toBeGreaterThan(0);
  expect(tokens.filter(Boolean)).toEqual([]);
  expect(asked).toEqual([]);
});

test('yes: that server gives the data, gets no token of this one, and its plugin page does not run', async ({ page }) => {
  await page.goto(`${home.baseUrl}/api/health`);
  await page.evaluate(() => localStorage.setItem('arra-tenant-token', 'home-token'));
  await page.goto(`${home.baseUrl}/tea?host=${encodeURIComponent(otherUrl)}`);
  await question(page).getByRole('button', { name: 'Use this server' }).click();
  await expect(page.getByText('does not run plugin pages of')).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.filter((r) => r.token !== null || r.path.endsWith('.mjs'))).toEqual([]);
  expect(await ranFrom(page)).toBeNull();
  const picker = page.locator('[data-space-picker]:visible').first(); // the list of own spaces is refused there
  await picker.getByRole('button').click();
  await expect(picker.getByRole('option', { name: /Default space/ })).toHaveAttribute('aria-selected', 'true');
  await expect(picker.locator('[data-space-note]')).toContainText(otherUrl);
});

test('the browser itself refuses script of another server, by import and by element', async ({ page }) => {
  await page.goto(`${home.baseUrl}/tea`);
  await expect(page.locator('#tea')).toBeVisible();
  expect(await page.evaluate((url) => import(url).then(() => 'ran', () => 'refused'), `${otherUrl}/x.mjs`)).toBe('refused');
  expect(await page.evaluate((url) => new Promise((done) => {
    const s = Object.assign(document.createElement('script'), { type: 'module', src: url, onload: () => done('ran'), onerror: () => done('refused') });
    document.head.append(s);
  }), `${otherUrl}/y.mjs`)).toBe('refused');
  await page.evaluate(() => { const s = document.createElement('script'); s.textContent = "window.ranFrom = 'inline'"; document.head.append(s); });
  expect(await ranFrom(page)).toBe('home');
  expect(asked).toEqual([]);
});

test('a server its owner listed: after the yes its plugin page runs', async ({ page }) => {
  await page.goto(`${listing.baseUrl}/tea?host=${encodeURIComponent(otherUrl)}`);
  await expect(question(page)).toContainText('Plugin pages of that server run inside this Studio');
  expect(asked).toEqual([]);
  await question(page).getByRole('button', { name: 'Use this server' }).click();
  await expect(page.locator('#tea')).toHaveText('tea from other');
});

test('the hosted Studio: asks for another local server too, and then runs the plugin page of that server', async ({ page, context }) => {
  const studio = 'https://studio.buildwithoracle.com';
  const local = home.baseUrl.replace('127.0.0.1', 'localhost');
  await context.grantPermissions(['local-network-access'], { origin: studio }).catch(() => {}); // a browser without that permission asks nobody
  // The hosted worker answers from this build; its default server is not running for this test.
  await page.route('http://localhost:47778/**', (route) => route.abort());
  await page.routeWebSocket(/localhost:47778/, () => {});
  const file = (path: string) => Bun.file(join(dist, path));
  await page.route(`${studio}/**`, async (route) => {
    const answer = await worker.fetch(new Request(route.request().url()), { ASSETS: { fetch: async (r) => {
      const { pathname } = new URL(r.url);
      return pathname !== '/' && await file(pathname).exists() ? new Response(file(pathname)) : new Response(file('index.html'));
    } } });
    await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: Buffer.from(await answer.arrayBuffer()) });
  });
  const first = await page.goto(`${studio}/tea?host=${local.replace('http://', '')}`);
  expect(first?.headers()['content-security-policy']).toContain('http://localhost:* http://127.0.0.1:*');
  await expect(question(page).locator('[data-asked-host]')).toHaveText(local);
  await expect(question(page)).toContainText('Plugin pages of that server run inside this Studio');
  await question(page).getByRole('button', { name: 'Use this server' }).click();
  await expect(page.locator('#tea')).toHaveText('tea from home');
  expect(await page.evaluate((url) => import(url).then(() => 'ran', () => 'refused'), 'https://oracle.example/x.mjs')).toBe('refused');
});

test('a long address: read in full in its box, both buttons in view; one longer than a name can be is refused', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const label = 'a'.repeat(60);
  await page.goto(`${home.baseUrl}/tea?host=${[label, label, label, label].join('.')}.zz:47778`);
  for (const name of [/^Use this server/, /^Stay with/]) await expect(question(page).getByRole('button', { name })).toBeInViewport({ ratio: 1 });
  await expect(question(page).locator('[data-asked-host]')).toContainText('.zz:47778');
  await page.goto(`${home.baseUrl}/tea?host=${Array(50).fill(label).join('.')}:1`);
  await expect(page.getByRole('dialog', { name: 'Not an arra server' })).toBeVisible();
});

test('the yes takes no click right after the question shows, or right after the window comes to the front', async ({ page }) => {
  await page.goto(`${home.baseUrl}/tea?host=${encodeURIComponent(otherUrl)}`);
  const yes = question(page).getByRole('button', { name: 'Use this server' });
  const click = () => yes.evaluate((button) => (button as HTMLButtonElement).click()); // no waiting for "enabled", like a person's second click
  await expect(yes).toBeVisible();
  await click();
  const box = (await yes.boundingBox())!;
  for (let i = 0; i < 6; i += 1) { // steady clicking on its place, longer than the wait
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(300);
  }
  await expect(yes).toBeDisabled();
  await expect(yes).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await click();
  await expect(yes).toBeDisabled();
  await expect(question(page)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('oracle-studio-host') ?? localStorage.getItem('arra-server'))).toBeNull();
  await expect(yes).toBeEnabled();
  await yes.click();
  await expect(page.getByText('does not run plugin pages of')).toBeVisible();
});

test('two things to know after each other: OK has the focus each time, and Enter closes it', async ({ page }) => {
  await page.goto(`${home.baseUrl}/api/health`);
  await page.evaluate(() => { localStorage.setItem('oracle-studio-host', 'https://a:b@oracle.example'); localStorage.setItem('arra-space', 'hub:tea'); });
  await page.goto(`${home.baseUrl}/tea?host=https://my.workers.dev`);
  for (const name of ['Not an arra server', 'Choose your space again']) {
    const note = page.getByRole('dialog', { name });
    await expect(note.getByRole('button', { name: 'OK' })).toBeFocused();
    if (name.startsWith('Choose')) await expect(note.locator('[data-removed]')).toHaveText(/: the chosen space\./);
    await page.keyboard.press('Enter');
    await expect(note).toHaveCount(0);
  }
  await expect(page.locator('#tea')).toHaveText('tea from home');
});

test('the space picker says what the requests carry: another tab chooses, this page stays where it is until it is loaded again', async ({ page, context }) => {
  await page.goto(`${home.baseUrl}/tea`);
  const tab = await context.newPage();
  await tab.goto(`${home.baseUrl}/tea`);
  const chip = page.getByLabel(/^Space: /).first();
  const carries = async () => {
    const [request] = await Promise.all([page.waitForRequest(/api\/list\?picker/), page.evaluate(() => { void fetch('/api/list?picker=1'); })]);
    return request.headers()['x-oracle-tenant'];
  };
  for (const [tenant, name] of [['*', 'Everything'], ['acme', 'acme']] as const) {
    const before = [await carries(), await chip.getAttribute('aria-label')];
    await tab.evaluate((value) => localStorage.setItem(`arra-tenant@${location.origin}`, value), tenant);
    expect([await carries(), await chip.getAttribute('aria-label')]).toEqual(before); // the request first: until it is back this page has heard of the write
    await page.reload();
    await expect(chip).toHaveAccessibleName(`Space: ${name}`);
    expect(await carries()).toBe(tenant);
  }
  await chip.click();
  await page.getByRole('option', { name: 'Default space' }).click();
  await expect.poll(() => tab.evaluate(() => localStorage.getItem(`arra-tenant@${location.origin}`))).toBeNull();
  await expect(page.getByLabel('Space: This machine').first()).toBeVisible();
});

test('a full storage, and a blocked one: Studio starts and says so; a yes that cannot be kept changes nothing', async ({ page, browser }) => {
  await page.goto(`${home.baseUrl}/tea?host=${encodeURIComponent(otherUrl)}`);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await question(page).getByRole('button', { name: 'Use this server' }).click();
  await expect(question(page).getByRole('alert')).toContainText('could not keep the choice');
  expect(asked).toEqual([]);
  const blocked = await browser.newPage();
  await blocked.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); });
  await blocked.goto(`${home.baseUrl}/tea`);
  await expect(blocked.getByRole('dialog', { name: 'Browser storage is not available' })).toBeVisible();
  await expect(blocked.locator('#tea')).toHaveText('tea from home');
  await blocked.close();
});
