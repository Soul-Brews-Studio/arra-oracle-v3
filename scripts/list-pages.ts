#!/usr/bin/env bun
/**
 * list-pages.ts: every Studio page path, read from the <Route> elements of frontend/src/App.tsx and the plugin
 * pages of frontend/src/plugins/pages.tsx.
 *
 * A route ending in `/*` mounts a component with its own <Routes> (e.g. vector/* -> VectorArea); that file is
 * read too, so /vector/search and /vector/index are listed. Each page is joined with its menu entry: the live
 * GET /api/v1/menu of $ORACLE_URL (default http://127.0.0.1:47778) when a server answers, else the static
 * page entries in src/menu/frontend.ts (API- and plugin-sourced menu items then show as "-").
 *
 *   bun scripts/list-pages.ts            # PATH  COMPONENT  MENU
 *   bun scripts/gen-routes.ts --pages    # same table
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import menu from '../src/menu/frontend.ts';

const ROOT = join(import.meta.dir, '..');
const APP = join(ROOT, 'frontend', 'src', 'App.tsx');
const ROUTE_RE = /<Route\s+(?:index\b|path="([^"]+)")[^\n]*?element=\{(.*)\}\s*\/>/g;
// Pages a plugin gates (frontend/src/plugins/pages.tsx): `{ plugin: 'feed', path: 'feed', element: <Feed /> }`.
const PLUGIN_PAGES = join(ROOT, 'frontend', 'src', 'plugins', 'pages.tsx');
const PLUGIN_PAGE_RE = /\{\s*plugin:\s*'[^']+',\s*path:\s*'([^']+)',\s*element:\s*(<[^}]*?\/>)\s*\}/g;
const IMPORT_RE = /import\s+(?:(\w+)|\{([^}]+)\})\s+from\s+'(\.[^']+)'/g;

export type Page = { path: string; component: string; file: string; menu?: string };

function resolveImport(fromFile: string, spec: string): string | undefined {
  const base = join(dirname(fromFile), spec);
  return [base, `${base}.tsx`, `${base}.ts`, join(base, 'index.tsx')].find((p) => /\.tsx?$/.test(p) && existsSync(p));
}

function importsOf(file: string, text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(IMPORT_RE)) {
    const names = m[1] ? [m[1]] : m[2].split(',').map((n) => n.trim().split(/\s+as\s+/).pop()!.trim());
    const target = resolveImport(file, m[3]);
    if (target) for (const n of names) if (n) out.set(n, target);
  }
  return out;
}

function componentOf(element: string): string {
  const names = [...element.matchAll(/<([A-Z]\w*)/g)].map((m) => m[1]).filter((n) => n !== 'RequireAuth');
  return names[0] ?? '?';
}

function join2(prefix: string, path: string | undefined): string {
  const tail = (path ?? '').replace(/^\//, '');
  const full = [prefix.replace(/\/$/, ''), tail].filter(Boolean).join('/');
  return `/${full.replace(/^\//, '')}`;
}

function pagesIn(file: string, prefix: string, seen: Set<string>): Page[] {
  if (seen.has(file)) return [];
  seen.add(file);
  // Drop comments first: a doc comment that quotes <Route .../> is not a route. Only comments that open a
  // line count, so the `/*` inside path="vector/*" is not taken for one.
  const text = readFileSync(file, 'utf-8').replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
  const imports = importsOf(file, text);
  const out: Page[] = [];
  for (const m of text.matchAll(ROUTE_RE)) {
    const path = m[1];
    if (path === '*') continue;
    const component = componentOf(m[2]);
    const target = imports.get(component);
    if (path?.endsWith('/*') && target) {
      out.push(...pagesIn(target, join2(prefix, path.slice(0, -2)), seen));
      continue;
    }
    out.push({ path: join2(prefix, path), component, file: relative(ROOT, target ?? file) });
  }
  return out;
}

function pluginPages(): Page[] {
  if (!existsSync(PLUGIN_PAGES)) return [];
  const text = readFileSync(PLUGIN_PAGES, 'utf-8');
  const imports = importsOf(PLUGIN_PAGES, text);
  return [...text.matchAll(PLUGIN_PAGE_RE)].map((m) => {
    const component = componentOf(m[2]);
    return { path: join2('/', m[1]), component, file: relative(ROOT, imports.get(component) ?? PLUGIN_PAGES) };
  });
}

type MenuEntry = { path: string; label: string; group: string; order: number };

export async function liveMenu(base = process.env.ORACLE_URL ?? 'http://127.0.0.1:47778'): Promise<MenuEntry[] | undefined> {
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/api/v1/menu`, { signal: AbortSignal.timeout(1500) });
    const body = (await res.json()) as { data?: { items?: MenuEntry[] } };
    return res.ok ? body.data?.items : undefined;
  } catch {
    return undefined;
  }
}

export function listPages(items: MenuEntry[] = menu): Page[] {
  const byPath = new Map(items.map((item) => [item.path, `${item.group}:${item.order} ${item.label}`]));
  const pages = [...pagesIn(APP, '/', new Set()), ...pluginPages()];
  const unique = new Map(pages.map((p) => [p.path, { ...p, menu: byPath.get(p.path) }]));
  return [...unique.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export function pageLines(pages: Page[]): string[] {
  return pages.map((p) => `PAGE   ${p.path.padEnd(28)} ${p.component.padEnd(24)} ${p.menu ?? '-'}`);
}

export async function printPages(): Promise<void> {
  const live = await liveMenu();
  console.error(live ? `menu: live /api/v1/menu (${live.length} items)` : 'menu: static src/menu/frontend.ts (no server answered)');
  console.log(pageLines(listPages(live)).join('\n'));
}

if (import.meta.main) await printPages();
