/**
 * Studio, built and served by a real arra, used by an admin through a relay that adds the login as `tailscale serve` does: what its pages
 * save goes through, because Studio's own fetch says who asks. The same login on a plain request saves nothing.
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { REPO_ROOT, startServer, type StartedServer } from '../_support/started-server.ts';

const dir = mkdtempSync(join(tmpdir(), 'studio-login-')), dist = join(dir, 'dist');
type Write = { method: string; path: string; mark: string | null; status: number; error?: string };
const writes: Write[] = [];
let arra: StartedServer;
let relay: Bun.Server<undefined>;
let base = '';
let who = 'boss@acme.test';

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const build = Bun.spawnSync(['bunx', '--bun', 'vite', 'build', '--outDir', dist], { cwd: join(REPO_ROOT, 'frontend'), stdout: 'pipe', stderr: 'pipe' });
  expect(build.exitCode, build.stderr.toString()).toBe(0);
  mkdirSync(join(dir, 'home'), { recursive: true });
  arra = await startServer({ timeoutMs: 45_000, env: { HOME: join(dir, 'home'), ORACLE_DATA_DIR: join(dir, 'data'), ORACLE_REPO_ROOT: dir, ORACLE_FRONTEND_DIST: dist, ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0',
    ORACLE_MCP_HTTP_TOKEN: 'made-up-master', ARRA_ADMIN_LOGINS: 'boss@acme.test', ARRA_API_TOKEN: '', ARRA_API_KEY: '', ORACLE_TENANT_TOKENS: '', ORACLE_PRIVATE_SPACES: '' } });
  relay = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
    const { pathname, search } = new URL(request.url);
    const headers = new Headers(request.headers);
    headers.set('tailscale-user-login', who);
    headers.set('x-forwarded-for', '100.64.0.7');
    headers.set('accept-encoding', 'identity');
    const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();
    const answer = await fetch(arra.baseUrl + pathname + search, { method: request.method, headers, body, redirect: 'manual' });
    const bytes = await answer.arrayBuffer();
    if (body && answer.status !== 308) writes.push({ method: request.method, path: pathname.replace('/api/v1/', '/api/'), mark: headers.get('x-requested-with'), status: answer.status, error: answer.ok ? undefined : new TextDecoder().decode(bytes) });
    return new Response([204, 304].includes(answer.status) ? null : bytes, { status: answer.status, headers: answer.headers });
  } });
  base = `http://127.0.0.1:${relay.port}`;
});
test.afterAll(async () => { await relay?.stop(true); await arra?.stop(); rmSync(dir, { recursive: true }); });
test.beforeEach(() => { writes.length = 0; who = 'boss@acme.test'; });

const saved = (path: string) => expect.poll(() => writes.find((w) => w.path.startsWith(path))).toMatchObject({ mark: 'arra-studio', status: 200 });
const typeSwitch = (page: Page) => page.locator('table input[role=switch]:not([disabled])').first();

test('the pages save: a content type, the tiers, the menu, a plugin', async ({ page }) => {
  await page.goto(`${base}/settings/content-types`);
  await typeSwitch(page).click();
  await saved('/api/content-types/');
  await page.goto(`${base}/settings/tiers`);
  await page.getByLabel('People can move notes between tiers').click();
  await saved('/api/tiers');
  await page.goto(`${base}/menu`);
  await page.evaluate(() => fetch('/api/menu/nav', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sections: [{ key: 'zz', label: 'ZZ', tabs: [{ label: 'ZZ', path: '/zz' }] }] }) }));
  await page.reload();
  writes.length = 0;
  await page.getByRole('button', { name: 'Reset all changes' }).click();
  await page.getByRole('button', { name: 'Reset all', exact: true }).click();
  await saved('/api/menu/nav');
  await page.goto(`${base}/plugins`);
  await page.getByRole('switch', { name: / (on|off)$/, disabled: false }).last().click();
  await saved('/api/plugins/catalog/');
});

type Ask = [method: string, path: string, body?: unknown];
/** The routes of core that no login opens: TOKEN_ONLY (src/server/login-writes.ts) over the route files, read in a process of its own with a made-up home. */
function tokenOnly(): Ask[] {
  const code = `const { scanRoutes } = await import('./scripts/gen-routes.ts'), { TOKEN_ONLY } = await import('./src/server/login-writes.ts');
    console.log('ROUTES ' + JSON.stringify(scanRoutes().routes.map((r) => [r.method, r.path]).filter(([m, p]) => TOKEN_ONLY.some((one) => one.test(m + ' ' + p.replace('/api/', ''))))));`;
  const run = Bun.spawnSync([process.execPath, '-e', code], { cwd: REPO_ROOT, env: { ...process.env, HOME: join(dir, 'home'), ORACLE_DATA_DIR: join(dir, 'list') }, stdout: 'pipe', stderr: 'pipe' });
  const line = run.stdout.toString().split('\n').find((one) => one.startsWith('ROUTES '));
  expect(line, run.stderr.toString()).toBeTruthy();
  return (JSON.parse(line!.slice(7)) as Array<[string, string]>).map(([method, path]) => [method, path.replace(/:\w+/g, 'zz'), {}]);
}
/** Each sent by the page itself with a plain fetch: method, path, status and the answer's error. */
const askFrom = (page: Page, list: Ask[]) => page.evaluate((all) => Promise.all(all.map(async ([method, path, body]) => {
  const res = await fetch(path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  return { route: `${method} ${path}`, status: res.status, error: String((await res.json().catch(() => null))?.error ?? '') };
})), list);

test('a plain fetch of any page here carries the mark, on every route that Studio writes', async ({ page }) => {
  await page.goto(`${base}/settings/content-types`);
  await expect(typeSwitch(page)).toBeVisible();
  const closed = tokenOnly().map(([method, path]) => `${method} ${path}`);
  const asked = ([['POST', '/api/settings', { locale: 'en' }], ['PUT', '/api/settings/tools', {}], ['POST', '/api/plugins/install', {}], 
    ['POST', '/api/vector/config/reload'], ['PATCH', '/api/vector/config', {}], ['POST', '/api/vector/index/start', {}], ['POST', '/api/indexer/vaults/ingest', {}], ['POST', '/api/connect/invites', {}]] as Ask[]).filter(([method, path]) => !closed.includes(`${method} ${path}`));
  const got = await askFrom(page, asked);
  expect(got.filter(({ status }) => status === 401 || status === 403)).toEqual([]);
  expect(writes.length).toBeGreaterThanOrEqual(asked.length);
  expect(writes.filter((w) => w.mark !== 'arra-studio')).toEqual([]);
});

test('the routes that take the master token only: the page sends the mark there too, and the login is refused with a sentence that names the token', async ({ page }) => {
  const asked = tokenOnly();
  expect(asked.map(([method, path]) => `${method} ${path}`)).toContain('POST /api/plugins/indexes');
  await page.goto(`${base}/settings/content-types`);
  await expect(typeSwitch(page)).toBeVisible();
  writes.length = 0;
  for (const { route, status, error } of await askFrom(page, asked)) {
    expect([route, status, error]).toEqual([route, 403, expect.stringContaining('it takes the master token')]);
    expect(error).toContain('ORACLE_MCP_HTTP_TOKEN');
  }
  const sent = writes.map((w) => `${w.method} ${w.path} ${w.mark} ${w.status}`);
  expect(sent.sort()).toEqual(asked.map(([method, path]) => `${method} ${path} arra-studio 403`).sort());
});

test('the same login on a plain request saves nothing, and a login that is no admin reads why on the page', async ({ page, request }) => {
  const plain = await request.put(`${base}/api/v1/content-types/decision`, { data: { enabled: false } });
  expect([plain.status(), (await plain.json()).error]).toEqual([403, expect.stringContaining('send the master token')]);
  who = 'ann@acme.test';
  await page.goto(`${base}/settings/content-types`);
  await typeSwitch(page).click();
  await expect(page.getByRole('alert')).toContainText('ann@acme.test');
});

test('Settings: the login adds a passkey with the code of the machine only and removes none, and switching the sign-in on shows it first', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const master = (body: unknown) => fetch(`${arra.baseUrl}/api/settings/`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer made-up-master' }, body: JSON.stringify(body) });
  expect((await master({ newPassword: ['zz', 'made', 'up', 'word'].join('-') })).status).toBe(200);
  await page.goto(`${base.replace('127.0.0.1', 'localhost')}/settings`); // a passkey wants https or localhost
  const add = page.getByRole('button', { name: 'Add a passkey' }), dialog = page.getByRole('dialog');
  await page.getByPlaceholder('Name for this passkey').fill('Made-up laptop');
  await add.click();
  await expect(page.getByText('Adding a passkey takes the 8-digit setup code or the master token')).toBeVisible();
  const { code } = await (await fetch(`${arra.baseUrl}/api/auth/passkey/setup-code`)).json() as { code: string }; // at the machine
  await page.getByPlaceholder('Setup code (8 digits)').fill(code);
  await add.click();
  await expect(page.getByText('Added "Made-up laptop" for localhost.')).toBeVisible();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('Removing a passkey takes the master token')).toBeVisible();
  writes.length = 0;
  await page.getByRole('button', { name: 'Disabled', exact: true }).click();
  await expect(dialog).toContainText('Passkeys made before the sign-in is switched on open it too');
  await expect(dialog).toContainText(/Made-up laptop · localhost · made \d/);
  expect(writes).toEqual([]);
  await dialog.getByRole('button', { name: 'Switch it on' }).click();
  await saved('/api/settings');
  expect((await master({ removePassword: true })).status).toBe(200);
});
