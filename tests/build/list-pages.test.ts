// `just pages` / `gen-routes.ts --pages` reads Studio pages from App.tsx and the nested <Routes> it mounts.
import { describe, expect, test } from 'bun:test';
import menu from '../../src/menu/frontend.ts';
import { listPages } from '../../scripts/list-pages.ts';

const pages = listPages();
const paths = pages.map((p) => p.path);

describe('list-pages', () => {
  test('reads top-level and nested pages', () => {
    expect(paths).toContain('/');
    expect(paths).toContain('/tools/mcp/:name');
    expect(paths).toContain('/vector/search');
    expect(paths.length).toBeGreaterThan(40);
  });

  test('a comment that quotes <Route> is not a page', () => {
    expect(paths.filter((p) => p.includes('/*') || p.startsWith('/vector/vector'))).toEqual([]);
  });

  test('every static menu page is a real page', () => {
    expect(menu.map((m) => m.path).filter((p) => !paths.includes(p))).toEqual([]);
  });

  test('menu entries are joined by path', () => {
    expect(pages.find((p) => p.path === '/storage')?.menu).toBe('tools:64 Storage');
  });
});
