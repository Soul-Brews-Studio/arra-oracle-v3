#!/usr/bin/env bun
/**
 * nav-map.ts: the Studio navigation as a table — every top-bar section, every tab under it, the page each tab
 * opens — plus the pages no tab reaches. Static: reads the default menu in frontend/shared-ui/src/sections.ts and the
 * router (scripts/list-pages.ts); no browser, no server. The header may draw a saved menu instead (GET /api/menu/nav).
 *
 *   bun scripts/nav-map.ts           # print the map
 *   bun scripts/nav-map.ts --check   # same, exit 1 on any XX row or orphan page (tests/build/nav-map.test.ts)
 *   just nav                         # the same
 *
 * A tab is XX when its path is not a router page, or when that page's component sends the browser to another
 * origin (window.location to http...): Feed and Schedule did that, to hosts that do not resolve (2026-12-05).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SECTIONS, sectionFor } from '../frontend/shared-ui/src/sections.ts';
import { listPages, type Page } from './list-pages.ts';

const ROOT = join(import.meta.dir, '..');
// Pages that are deliberately outside the bar: sign-in, debug, legacy paths that redirect into a tab, and /map, the
// Memory shell whose tabs are the installed view plugins' (views, time-travel, brain-view), not the baked default's.
export const OFF_BAR = new Set(['/map', '/login', '/debug', '/__debug', '/graph', '/graph3d', '/superseded', '/evolution', '/handoff', '/learn', '/feed', '/schedule', '/vector/results']);
const LEAVES_RE = /window\.location\.(?:replace|assign)\(\s*[`'"]?\$?\{?[A-Z_]*ORIGIN|window\.location\.(?:replace|assign|href)\s*\(?=?\s*[`'"]https?:/;

const sample = (path: string) => path.replace(/:[^/]+/g, 'x');
const matcher = (pattern: string) => new RegExp(`^${pattern.replace(/:[^/]+/g, '[^/]+')}$`);

export type NavRow = { section: string; tab: string; path: string; page?: Page; problem?: string };

function pageFor(pages: Page[], path: string): Page | undefined {
  const pathname = path.split('?')[0];
  return pages.find((p) => p.path === pathname) ?? pages.find((p) => p.path.includes(':') && matcher(p.path).test(pathname));
}

export function leavesSource(source: string): boolean {
  return LEAVES_RE.test(source);
}

function leavesSite(page: Page): boolean {
  return leavesSource(readFileSync(join(ROOT, page.file), 'utf-8'));
}

export function navMap(pages: Page[] = listPages()) {
  const rows: NavRow[] = DEFAULT_SECTIONS.flatMap((s) =>
    s.tabs.map((t) => {
      const page = pageFor(pages, t.path);
      const problem = !page ? 'no such page (router has no route)' : leavesSite(page) ? 'leaves the site' : undefined;
      return { section: s.label, tab: t.label, path: t.path, page, problem };
    }),
  );
  const orphans = pages.filter((p) => !OFF_BAR.has(p.path) && !sectionFor(sample(p.path), new URLSearchParams()));
  const offBar = pages.filter((p) => OFF_BAR.has(p.path));
  return { rows, orphans, offBar };
}

export function navLines({ rows, orphans, offBar }: ReturnType<typeof navMap>): string[] {
  const out: string[] = [];
  let last = '';
  for (const r of rows) {
    const head = r.section === last ? '' : r.section;
    last = r.section;
    out.push(`${r.problem ? 'XX' : 'OK'}  ${head.padEnd(10)} ${r.tab.padEnd(16)} ${r.path.padEnd(20)} ${(r.page?.component ?? '-').padEnd(22)} ${r.problem ?? ''}`.trimEnd());
  }
  out.push('');
  out.push(orphans.length ? `XX  orphan pages (router has them, no tab reaches them): ${orphans.map((p) => p.path).join(' ')}` : 'OK  orphan pages: none');
  out.push(`--  off the bar on purpose: ${offBar.map((p) => p.path).join(' ')}`);
  const bad = rows.filter((r) => r.problem).length + orphans.length;
  out.push(`sections=${DEFAULT_SECTIONS.length} tabs=${rows.length} pages=${rows.length - rows.filter((r) => !r.page).length} bad=${bad}`);
  return out;
}

if (import.meta.main) {
  const map = navMap();
  console.log(navLines(map).join('\n'));
  if (process.argv.includes('--check') && (map.rows.some((r) => r.problem) || map.orphans.length)) process.exit(1);
}
