/** An older saved `knowledge: { enabled: false }` still turns the three pages off; an own choice wins (#3353). */
import { expect, test } from 'bun:test';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { resolveCatalog } from '@/catalog/resolve.ts';

const state = (saved: Parameters<typeof resolveCatalog>[0]['saved']) =>
  Object.fromEntries(resolveCatalog({ builtin: BUILTIN_PLUGINS, saved }).map((p) => [p.name, p.enabled]));

test('legacy knowledge off: tiers, traces and knowledge-feed are off, the required server half stays on', () => {
  expect(state({ knowledge: { enabled: false } })).toMatchObject({ tiers: false, traces: false, 'knowledge-feed': false, knowledge: true });
});

test('a plugin with its own saved switch ignores the legacy one', () => {
  expect(state({ knowledge: { enabled: false }, traces: { enabled: true } })).toMatchObject({ traces: true, tiers: false, 'knowledge-feed': false });
});
