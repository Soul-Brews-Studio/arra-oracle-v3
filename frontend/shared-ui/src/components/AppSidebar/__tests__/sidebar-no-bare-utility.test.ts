/**
 * A plugin sheet is linked after the Studio's CSS at the same specificity: a bare `.flex{display:none}` in it once broke the
 * host header (docs/design/plugin-sdk.md, Styles). The sidebar must not be breakable that way: its structure is in
 * sidebar.css under unique `sb-*` classes and `[data-sb]` attributes, and its markup uses only those plus daisyUI components.
 */
import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dir, '..');
const shell = join(dir, '../AppShell');
const sources = [dir, shell].flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.tsx')).map((f) => join(d, f)));

/** daisyUI component classes the sidebar uses; a plugin does not define these either, and the Studio's utilities are not among them. */
const DAISY = new Set(['btn', 'btn-ghost', 'btn-sm', 'btn-square', 'tooltip', 'tooltip-right', 'menu', 'drawer', 'lg:drawer-open', 'drawer-toggle', 'drawer-content', 'drawer-side', 'drawer-overlay']);

test('sidebar.css: every selector names an sb-* class or a [data-sb] attribute', () => {
  const css = readFileSync(join(dir, 'sidebar.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [...css.matchAll(/([^{}@]+)\{/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()).filter(Boolean));
  expect(selectors.length).toBeGreaterThan(20);
  for (const selector of selectors) {
    if (selector.startsWith('media ')) continue;                             // an @media prelude, not a selector
    expect([selector, /\.sb-|\[data-sb/.test(selector)]).toEqual([selector, true]);
  }
});

test('sidebar.css defines none of the bare utilities a plugin sheet might also define', () => {
  const css = readFileSync(join(dir, 'sidebar.css'), 'utf8');
  for (const utility of ['flex', 'grid', 'hidden', 'block', 'inline', 'sr-only', 'fixed', 'absolute', 'relative', 'sticky', 'w-full']) {
    expect(new RegExp(`(^|[\\s,}])\\.${utility}\\s*[{,]`).test(css)).toBe(false);
  }
});

test('the components set no class a plugin sheet could override: sb-* and daisyUI components only, no utility', () => {
  const found: string[] = [];
  for (const file of sources) {
    const code = readFileSync(file, 'utf8');
    for (const m of code.matchAll(/className="([^"]*)"/g)) for (const token of m[1].split(/\s+/).filter(Boolean)) found.push(token);
  }
  expect(found.length).toBeGreaterThan(15);
  const loose = [...new Set(found)].filter((token) => !token.startsWith('sb-') && !DAISY.has(token));
  expect(loose).toEqual([]);
});

test('no component builds a class from a template or helper (a utility could hide there)', () => {
  for (const file of sources) expect([file, /className=\{/.test(readFileSync(file, 'utf8'))]).toEqual([file, false]);
});
