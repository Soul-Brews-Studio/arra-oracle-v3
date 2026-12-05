// `just nav`: every top-bar tab opens a real page that stays on this site, and every page has a tab.
// Feed and Schedule tabs once sent the browser to hosts that do not resolve; 19 new pages had no tab (2026-12-05).
import { describe, expect, test } from 'bun:test';
import { navMap } from '../../scripts/nav-map.ts';

const map = navMap();

describe('Studio nav map', () => {
  test('every tab opens a router page that stays on the site', () => {
    expect(map.rows.filter((r) => r.problem).map((r) => `${r.section}/${r.tab} ${r.path}: ${r.problem}`)).toEqual([]);
  });

  test('no orphan pages: each page is reached from a tab, or is off the bar on purpose', () => {
    expect(map.orphans.map((p) => p.path)).toEqual([]);
  });

  test('the off-site detector catches the old Feed page', async () => {
    const { leavesSource } = await import('../../scripts/nav-map.ts');
    const old = "const FEED_ORIGIN = 'https://feed.buildwithoracle.com';\nwindow.location.replace(`${FEED_ORIGIN}/${qs}`);";
    expect(leavesSource(old)).toBe(true);
    expect(leavesSource("navigate('/feed', { replace: true });")).toBe(false);
  });
});
