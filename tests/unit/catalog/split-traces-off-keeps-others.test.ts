/** Turning `traces` off hides /traces and its tab only; /memory and /feed stay (#3353). */
import { expect, test } from 'bun:test';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { buildNav } from '@/catalog/nav-build.ts';
import { resolveCatalog } from '@/catalog/resolve.ts';

test('traces off: only its tab leaves the header', () => {
  const catalog = resolveCatalog({ builtin: BUILTIN_PLUGINS, saved: { traces: { enabled: false } } });
  const on = Object.fromEntries(catalog.map((p) => [p.name, p.enabled]));
  expect(on).toMatchObject({ traces: false, tiers: true, 'knowledge-feed': true, knowledge: true });
  const drawn = buildNav(catalog, null).sections.flatMap((s) => s.tabs.map((t) => t.path));
  expect(drawn).not.toContain('/traces');
  expect(drawn).toEqual(expect.arrayContaining(['/memory', '/feed']));
});
