import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { builtinOwnsName } from '@/catalog/builtin-guard.ts';
import { DEFAULT_NAV } from '@/menu/studio-nav.ts';
import { DEFAULT_SECTIONS } from '../../frontend/shared-ui/src/sections.ts';

// The Studio Hub page moved to the plugin Soul-Brews-Studio/arra-hub (docs/RETIRED.md, 2026-12-20). Core keeps the API only.
const root = join(import.meta.dir, '..', '..');

test('no built-in hub def, and no built-in def serves /hub', () => {
  expect(BUILTIN_PLUGINS.some((p) => p.name === 'hub')).toBe(false);
  expect(BUILTIN_PLUGINS.flatMap((p) => p.pages ?? []).some((pg) => pg.path === '/hub' || pg.react === 'Hub')).toBe(false);
  expect(builtinOwnsName('hub')).toBe(false); // installing arra-hub is a plain install
});

test('the default nav, on the server and in the frontend, has no hub section or /hub tab', () => {
  for (const nav of [DEFAULT_NAV, DEFAULT_SECTIONS]) {
    expect(nav.some((s) => s.key === 'hub')).toBe(false);
    expect(nav.flatMap((s) => s.tabs).some((t) => t.path.startsWith('/hub'))).toBe(false);
  }
});

test('/hub is not a built-in Studio page', () => {
  expect(existsSync(join(root, 'frontend/src/pages/Hub.tsx'))).toBe(false);
  expect(existsSync(join(root, 'frontend/src/hub'))).toBe(false);
  const pages = readFileSync(join(root, 'frontend/src/plugins/pages.tsx'), 'utf8');
  expect(pages).not.toMatch(/plugin: 'hub'|pages\/Hub|<Hub\b/);
});
