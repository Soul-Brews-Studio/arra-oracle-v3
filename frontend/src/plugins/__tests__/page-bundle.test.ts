/**
 * Page type B (docs/design/plugin-sdk.md): a plugin ships a prebuilt ESM bundle and the Studio lends React, the router
 * and the shared UI. Here the fixture plugin (tests/fixtures/plugin-react-page) is built the way an author would, then
 * loaded against the real shims in public/plugin-host/ and rendered with the Studio's own React: if the bundle carried
 * its own React, or a shim pointed at another copy, its hooks would throw "Invalid hook call".
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { BasePathProvider } from '@ui-oracle/shared-ui';
import { buildFixture, EXTERNAL } from '../../../../tests/fixtures/plugin-react-page/build';
import { buildShims } from '../../../scripts/plugin-host-shims';
import { HOST_MODULES, HOST_SHIMS, installPluginHostModules } from '../host-modules';

const shimDir = join(import.meta.dir, '../../../public/plugin-host');
const tmp = mkdtempSync(join(tmpdir(), 'arra-page-bundle-'));
let bundle = '';
let page: { name: string; Page: (props: { host: { plugin: string } }) => unknown };

beforeAll(async () => {
  installPluginHostModules();
  const built = join(await buildFixture(tmp), 'fixture.page.mjs');
  bundle = readFileSync(built, 'utf8');
  // The browser's import map is the one thing bun has no equivalent of: point each specifier at its shim by hand.
  let linked = bundle;
  for (const [specifier, file] of Object.entries(HOST_SHIMS)) linked = linked.replaceAll(`"${specifier}"`, `"file://${join(shimDir, file)}"`);
  const out = join(tmp, 'linked.mjs');
  writeFileSync(out, linked);
  page = (await import(out)).default;
});
afterAll(() => rmSync(tmp, { recursive: true }));

test('the shims on disk are what the lent modules generate (run bun frontend/scripts/plugin-host-shims.ts)', () => {
  for (const [file, source] of Object.entries(buildShims())) expect(readFileSync(join(shimDir, file), 'utf8')).toBe(source);
});

test('index.html maps exactly the lent specifiers to their shims, before the module script', () => {
  const html = readFileSync(join(import.meta.dir, '../../../index.html'), 'utf8');
  const map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)![1]).imports as Record<string, string>;
  expect(map).toEqual(Object.fromEntries(Object.entries(HOST_SHIMS).map(([specifier, file]) => [specifier, `/plugin-host/${file}`])));
  expect(html.indexOf('importmap')).toBeLessThan(html.indexOf('type="module"'));
  expect(Object.keys(map).sort()).toEqual([...EXTERNAL].sort());
});

test('the bundle leaves React, the router and the shared UI to the host: it is small and imports only those', () => {
  expect(bundle.length).toBeLessThan(5_000);
  const specifiers = [...bundle.matchAll(/from"([^"]+)"/g)].map((m) => m[1]);
  expect(specifiers.length).toBeGreaterThan(0);
  for (const specifier of specifiers) expect(EXTERNAL).toContain(specifier);
  expect(bundle).not.toContain('react.production');
});

test('there is one React: a shim re-exports the Studio\'s instance, not a copy', () => {
  for (const specifier of Object.keys(HOST_SHIMS)) expect((globalThis as { __arraHost?: unknown }).__arraHost).toHaveProperty(specifier);
  expect(HOST_MODULES.react.useState).toBe(require('react').useState);
  expect(HOST_MODULES['@arra/ui'].PageShell).toBe(require('@ui-oracle/shared-ui').PageShell);
});

test('the bundle default-exports a page and renders on host React with router and base-path context', () => {
  expect(page.name).toBe('fixture-page');
  const html = renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: ['/fixture'] },
      createElement(BasePathProvider, { value: '' }, createElement(page.Page as never, { host: { plugin: 'fixture-page' } }))),
  );
  expect(html).toContain('Fixture page');
  expect(html).toContain('clicked 0');                         // useState ran on the host's React
  expect(html).toContain('data-one-react="true"');             // the bundle's React is the Studio's
  expect(html).toContain('<code>/fixture</code>');             // useLocation: the Studio's router context
  expect(html).toContain('href="/fixture-dom"');               // AppLink from @arra/ui
  expect(html).toContain('EmptyState comes from @arra/ui');   // EmptyState from @arra/ui
});
