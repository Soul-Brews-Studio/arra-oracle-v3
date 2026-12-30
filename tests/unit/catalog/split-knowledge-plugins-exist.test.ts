/** The Memory pages are three plugins of their own (#3353): each has its page and its menu path in the catalog. */
import { expect, test } from 'bun:test';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { resolveCatalog } from '@/catalog/resolve.ts';

const catalog = resolveCatalog({ builtin: BUILTIN_PLUGINS });
const get = (name: string) => catalog.find((p) => p.name === name);

test.each([
  ['tiers', '/memory', 'memory'],
  ['traces', '/traces', 'search'],
  ['knowledge-feed', '/feed', 'memory'],
])('%s owns page %s and its menu entry', (name, path, section) => {
  const plugin = get(name);
  expect(plugin).toMatchObject({ enabled: true, source: 'builtin' });
  expect(plugin?.required).toBeUndefined();
  expect(plugin?.pages?.map((p) => p.path)).toEqual([path]);
  expect(plugin?.menu?.map((m) => ({ path: m.path, section: m.section }))).toEqual([{ path, section }]);
});

test('knowledge keeps the server half and the note page, and no Memory tab', () => {
  const knowledge = get('knowledge');
  expect(knowledge).toMatchObject({ required: true, enabled: true });
  expect(knowledge?.menu ?? []).toEqual([]);
  expect(knowledge?.pages?.map((p) => p.path)).toEqual(['/doc/:id']);
  expect(knowledge?.extensions).toContain('traces');
});
