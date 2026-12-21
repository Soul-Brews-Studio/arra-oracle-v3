/** #3164: a plugin's page lists the plugins that depend on it ("Needed by"), each on or off. */
import { afterEach, expect, test } from 'bun:test';
import { detail, hangUp, part, plugin, seed, text } from './detail-kit';

afterEach(hangUp);

test('Needed by: every plugin that depends on this one, the ones that are on first, each linked to its page', async () => {
  await seed(
    plugin('viz-data', { tier: 'core', source: 'builtin', dependents: ['resting', 'views', 'brain-view'] }),
    plugin('resting', { depends: ['viz-data'], enabled: false, why: 'turned off' }),
    plugin('views', { depends: ['viz-data'] }),
    plugin('brain-view', { depends: ['viz-data'] }),
  );
  const html = detail('viz-data');
  const row = (name: string) => part(html, 'li', `data-needed-by="${name}"`);

  expect(text(part(html, 'h2', 'id="needed-by-title"'))).toBe('Needed by');
  expect(text(row('views'))).toBe('views on');
  expect(text(row('brain-view'))).toBe('brain-view on');
  expect(text(row('resting'))).toBe('resting off');
  expect(row('views')).toContain('href="/plugins/views"');
  expect([...html.matchAll(/data-needed-by="([^"]+)"/g)].map((m) => m[1])).toEqual(['views', 'brain-view', 'resting']);
});

test('a plugin that only others need has no Needs heading', async () => {
  await seed(plugin('viz-data', { dependents: ['views'] }), plugin('views', { depends: ['viz-data'] }));
  const html = detail('viz-data');
  expect(html).toContain('id="needed-by-title"');
  expect(html).not.toContain('id="needs-title"');
});
