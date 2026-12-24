/**
 * A tier's page of Memory in a real browser, with made-up notes: what only a drawn page can show. The tab row scrolls without a
 * bar under it, fits a laptop and stands still from tab to tab, a note's menu opens inside the window, and a phone is never wider
 * than itself.
 */
import { expect, test, type Page } from '@playwright/test';

const tier = (key: string, label: string, order: number, extra = {}) => ({ key, label, color: '#3b6fb6', order, enabled: true, search: 'normal', fade: 'normal', from: [], ...extra });
const TIERS = [tier('resonance', 'Resonance', 0), tier('principle', 'Principle', 1), tier('memory', 'Memory', 2), tier('learning', 'Learning', 3), tier('retro', 'Retro', 4), tier('dream', 'Dream', 5),
  tier('bible', 'Bible', 6), tier('religion', 'Religion', 7), tier('archive', 'Archive', 9, { locked: true })];
const NOTES = ['north', 'south'].map((pond, i) => ({
  id: `made-up-${i}`, tier: 'learning', chunks: 3, created_at: '2026-12-21T09:00:00Z',
  source_file: `github.com/made-up/pond-oracle/ψ/memory/learnings/2026-12-21_the-${pond}-pond-and-its-${'very-'.repeat(12)}long-name.md`,
  title: `2026-12-21_the-${pond}-pond-and-its-${'very-'.repeat(12)}long-name - Levels: | Pond | Level |`, preview: `|---|---| | **${pond}** | \`${'low-'.repeat(40)}\` |`,
}));

async function open(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  const answer = (path: RegExp, json: unknown) => page.route(path, (route) => route.fulfill({ json }));
  await answer(/\/api\/(v1\/)?tiers(\?|$)/, { tiers: TIERS, views: { superseded: { enabled: true } }, human_move: true });
  await answer(/\/api\/(v1\/)?tiers\/counts/, { counts: { resonance: 765, learning: 54, retro: 50 }, superseded: 38 });
  await answer(/\/api\/(v1\/)?tiers\/(superseded|archive)\/docs/, { docs: [], total: 0 });
  await page.route(/\/api\/(v1\/)?tiers\/learning\/docs/, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') ?? '';
    if (q) await new Promise((done) => setTimeout(done, 700));
    const docs = NOTES.filter((note) => note.source_file.includes(q));
    await route.fulfill({ json: { docs, total: docs.length } });
  });
  await page.addInitScript(() => { localStorage.setItem('arra:studio-mode', 'advanced'); });
  await page.goto('/memory?tier=learning');
  await expect(page.getByRole('link', { name: /^The north pond/ })).toBeVisible();
}
const tray = (page: Page) => page.locator('[data-subnav], [data-tier-tabs-inline]').filter({ has: page.locator('[data-tier-tabs]') })
  .evaluate((el) => ({ bar: (el as HTMLElement).offsetHeight - el.clientHeight - parseFloat(getComputedStyle(el).borderBottomWidth), hidden: el.scrollWidth - el.clientWidth }));

test('a laptop shows every tab, and no page shows a bar under them', async ({ page }) => {
  await open(page, 1280);
  expect(await tray(page)).toEqual({ bar: 0, hidden: 0 });
  await expect(page.getByRole('tab', { name: 'Memory', exact: true })).toBeVisible(); // no "0" beside an empty tier's name
  await page.setViewportSize({ width: 360, height: 800 });
  const phone = await tray(page);
  expect(phone.bar).toBe(0);
  expect(phone.hidden).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('the tabs stand still when another one is opened', async ({ page }) => {
  await open(page, 1280);
  const at = async (name: RegExp) => (await page.getByRole('tab', { name }).boundingBox())?.y;
  const before = await at(/^Superseded/);
  for (const name of [/^Superseded/, /^Archive/]) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    expect(await at(/^Superseded/)).toBe(before);
  }
});

test('the last note: words instead of Markdown, and its menu opens past the edge of the list', async ({ page }) => {
  await open(page, 1280);
  const last = page.locator('li').filter({ hasText: 'The south pond' });
  await expect(last).not.toContainText('|');
  await expect(last).toContainText('Dec 21, 2026 · pond-oracle · 3 parts');
  await last.getByRole('button', { name: /^Move to tier/ }).click();
  await last.getByRole('menuitem', { name: 'Retro' }).click({ trial: true });
  for (const width of [360, 430, 700, 900]) {
    await page.setViewportSize({ width, height: 800 });
    const menu = await last.getByRole('menu').boundingBox();
    expect(menu!.x).toBeGreaterThanOrEqual(0);
    expect(menu!.x + menu!.width).toBeLessThanOrEqual(width);
  }
});

test('a search says how many it found, and no number while it looks', async ({ page }) => {
  await open(page, 1280);
  const line = page.locator('[data-page-title] p');
  await expect(line).toHaveText('2 notes · split into 54 parts');
  await page.getByRole('searchbox').fill('south pond'); // as the title says it; the file has a dash there
  await expect(line).not.toContainText('2');
  await expect(line).toHaveText('1 found');
  await expect(page.locator('li').filter({ hasText: 'The south pond' })).toContainText('2026-12-21_the-south-pond');
});
