/**
 * Studio, built and served by a real arra that has two private spaces. A browser that remembers this space without its token gets a 400 on every
 * path: Studio gives the reason and the way back on every page, and the right token opens the space. Tabs share the chosen space, so what one
 * does must not cost another its typed text. And a page whose read fails, or that cannot be drawn, leaves the rest of Studio standing.
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { REPO_ROOT, startServer, type StartedServer } from '../_support/started-server.ts';

const dir = mkdtempSync(join(tmpdir(), 'studio-refused-')), dist = join(dir, 'dist');
let arra: StartedServer;
let base = '';
let faults: string[] = [];

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const build = Bun.spawnSync(['bunx', '--bun', 'vite', 'build', '--outDir', dist], { cwd: join(REPO_ROOT, 'frontend'), stdout: 'pipe', stderr: 'pipe' });
  expect(build.exitCode, build.stderr.toString()).toBe(0);
  mkdirSync(join(dir, 'home'), { recursive: true });
  arra = await startServer({ timeoutMs: 45_000, env: { HOME: join(dir, 'home'), ORACLE_DATA_DIR: join(dir, 'data'), ORACLE_REPO_ROOT: dir, ORACLE_FRONTEND_DIST: dist, ORACLE_EMBEDDER: 'none',
    ORACLE_PRIVATE_SPACES: 'cedar,maple', ORACLE_TENANT_TOKENS: JSON.stringify({ cedar: 'made-up-token', maple: 'made-up-maple-token' }), ORACLE_MCP_HTTP_TOKEN: '', ARRA_API_TOKEN: '', ARRA_API_KEY: '' } });
  base = arra.baseUrl;
});
test.afterAll(async () => { await arra?.stop(); rmSync(dir, { recursive: true }); });

test.beforeEach(async ({ page }) => {
  faults = [];
  page.on('pageerror', (error) => faults.push(error.message));
  await page.goto(`${base}/`);
  await page.evaluate(() => localStorage.setItem('arra:studio-mode', 'advanced'));
});
test.afterEach(() => { expect(faults).toEqual([]); });

const remember = (page: Page, space: string) => page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [`arra-tenant@${base}`, space]);
const kept = (page: Page) => page.evaluate((key) => localStorage.getItem(key), `arra-tenant@${base}`);
const notice = (page: Page, space = 'cedar') => page.getByRole('heading', { name: `"${space}" asks for a token` });
const menu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' });
const giveToken = async (page: Page, token: string) => {
  await page.getByText('I have the token').click();
  await page.getByLabel('Token', { exact: true }).fill(token);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
};

test('every page gives the reason, none is white or busy, and one press opens the default space', async ({ page }) => {
  await expect(menu(page)).toBeVisible();
  await remember(page, 'cedar');
  for (const path of ['/activity', '/plugins', '/search', '/settings', '/system/summary', '/doc/made-up', '/no-such-page', '/']) {
    await page.goto(base + path);
    await expect(notice(page), path).toBeVisible();
    await expect(page.getByText('this browser has none'), path).toBeVisible();
    await expect(page.getByText('is busy'), path).toHaveCount(0);
    expect(await kept(page), path).toBe('cedar'); // it never goes back by itself
  }
  await expect(notice(page)).toBeFocused();
  await page.keyboard.press('Enter'); // a key that was still down opens nothing
  await expect(notice(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Open the default space' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  expect(await kept(page)).toBeNull();
});

test('a wrong token is said, the right one opens the space', async ({ page }) => {
  await remember(page, 'cedar');
  await page.goto(`${base}/`);
  await giveToken(page, 'made-up-token\u200b'); // a sign nobody sees came with the copy
  await expect(page.getByText('This token cannot be sent')).toBeVisible();
  await page.reload();
  await giveToken(page, 'other');
  await expect(page.getByText('did not take the token')).toBeVisible();
  await giveToken(page, 'made-up-token');
  await expect(menu(page)).toBeVisible();
  await expect(page.getByLabel('Space: cedar').first()).toBeVisible();
  expect(await kept(page)).toBe('cedar');
});

const back = (page: Page) => page.evaluate(() => { window.dispatchEvent(new Event('focus')); }); // the person comes back to the tab
/** The spaces the notes that left this page were for, null for the default one. (Chrome shows no header of ours on the request that follows a redirect.) */
const notesOf = (page: Page) => {
  const went: Array<string | null> = [];
  page.on('request', (request) => { if (request.method() === 'POST' && request.url().endsWith('/learn') && !request.redirectedFrom()) went.push(request.headers()['x-oracle-tenant'] ?? null); });
  return went;
};

test('another tab chooses the private space while a note is typed: this page stays where it is, and so does the note', async ({ page, context }) => {
  const went = notesOf(page);
  await page.goto(`${base}/memory?new=1`);
  const panel = page.getByRole('form', { name: 'New note' });
  await panel.getByLabel('Content').fill('half a made-up note');
  const other = await context.newPage();
  await other.goto(`${base}/`);
  await remember(other, 'cedar');
  await other.reload();
  await expect(notice(other)).toBeVisible();
  await back(page);
  await expect(page.getByLabel('Space: This machine').first()).toBeVisible();
  await panel.getByRole('button', { name: 'Save note' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(went).toEqual([null]);
});

test('another tab takes the token away while a note is typed: the text stays under a line that says why, and it is saved when the token is back', async ({ page, context }) => {
  const went = notesOf(page);
  const token = (tab: Page, value: string) => tab.evaluate((v) => { const key = `arra-tenant-token@${location.origin}`; if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); }, value);
  await remember(page, 'cedar');
  await token(page, 'made-up-token');
  await page.goto(`${base}/memory?new=1`);
  const panel = page.getByRole('form', { name: 'New note' }), text = panel.getByLabel('Content');
  await text.fill('half a made-up note');
  const other = await context.newPage();
  await other.goto(`${base}/`);
  await expect(menu(other)).toBeVisible();
  await token(other, '');
  await other.reload();
  await other.getByRole('button', { name: 'Open the default space' }).click();
  await expect(menu(other)).toBeVisible();

  const line = page.getByRole('alert').filter({ hasText: '"cedar" asks for a token' });
  await back(page);
  await expect(line).toBeVisible();
  await panel.getByRole('button', { name: 'Save note' }).click();
  await expect(panel.getByRole('alert')).toContainText('tenant token required');
  await expect(text).toHaveValue('half a made-up note');

  await token(other, 'made-up-token');
  await back(page);
  await expect(line).toHaveCount(0);
  await panel.getByRole('button', { name: 'Save note' }).click();
  await expect(panel).toHaveCount(0);
  expect(went).toEqual(['cedar', 'cedar']); // the refused one and the saved one: never the default space, which the other tab has chosen
});

test('two tabs show the notice: the token that is saved in one opens the other too', async ({ page, context }) => {
  await remember(page, 'cedar');
  const tabs = [page, await context.newPage()];
  for (const tab of tabs) {
    await tab.goto(`${base}/`);
    await expect(notice(tab)).toBeVisible();
  }
  await giveToken(page, 'made-up-token');
  for (const tab of tabs) await expect(menu(tab)).toBeVisible();
  expect(await kept(page)).toBe('cedar');
});

test('two tabs show the notice for two spaces: the token that is saved in one opens that space there, and moves nothing else', async ({ page, context }) => {
  const other = await context.newPage();
  for (const [tab, space] of [[other, 'maple'], [page, 'cedar']] as const) {
    await remember(page, space);
    await tab.goto(`${base}/`);
    await expect(notice(tab, space)).toBeVisible();
  }
  await giveToken(page, 'made-up-token');
  await expect(page.getByLabel('Space: cedar').first()).toBeVisible();
  await expect(other.getByText('did not take the token')).toBeVisible(); // it has looked again, in its own place
  await expect(notice(other, 'maple')).toBeVisible();
  expect(await kept(page)).toBe('cedar'); // the last choice of the person, and not of a tab that loaded by itself
});

test('a read that fails: its reason on the page, and the menu around it', async ({ page }) => {
  await page.route('**/dashboard/summary*', (route) => route.fulfill({ status: 503, json: { success: false, error: 'made-up trouble' } }));
  await page.goto(`${base}/activity`);
  await expect(page.getByRole('alert')).toContainText('made-up trouble');
  await expect(menu(page)).toBeVisible();
  await expect(page.getByText('No knowledge gaps')).toHaveCount(0);
  await page.getByRole('button', { name: 'Load it again' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Load it again' })).toBeFocused(); // it failed again, and the keyboard is where it was
  await page.unroute('**/dashboard/summary*');
  await page.keyboard.press('Enter');
  await expect(page.getByText('No knowledge gaps')).toBeVisible();
});

test('a page that cannot be drawn: a card in its place, and the next page is drawn', async ({ page }) => {
  await page.route('**/dashboard/growth*', (route) => route.fulfill({ json: { made: 'up' } }));
  await page.goto(`${base}/activity`);
  await expect(page.getByRole('alert')).toContainText('This page could not be drawn');
  await menu(page).getByRole('button', { name: 'System' }).click(); // opens the group and its first page
  await expect(page.getByRole('heading', { name: 'Oracle Overview' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
