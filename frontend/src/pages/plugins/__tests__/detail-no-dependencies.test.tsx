/** #3164: a plugin that needs nothing and that nothing needs shows neither heading. */
import { afterEach, expect, test } from 'bun:test';
import { detail, hangUp, plugin, seed, text } from './detail-kit';

afterEach(hangUp);

test('no dependencies and no dependents: neither Needs nor Needed by is drawn', async () => {
  await seed(plugin('solo'), plugin('other', { depends: ['third'], dependents: ['third'] }), plugin('third', { depends: ['other'], dependents: ['other'] }));
  const html = detail('solo');
  expect(text(html)).toContain('the solo plugin');   // the page itself is drawn
  expect(html).not.toContain('id="needs-title"');
  expect(html).not.toContain('id="needed-by-title"');
  expect(text(html)).not.toContain('Needs');
  expect(text(html)).not.toContain('Needed by');
  expect(html).not.toContain('data-need');
});

test('a catalog from a server older than dependencies (no `dependents` field) draws the page without them', async () => {
  const old = plugin('solo') as Partial<ReturnType<typeof plugin>>;
  delete old.dependents;
  await seed(old as ReturnType<typeof plugin>);
  const html = detail('solo');
  expect(text(html)).toContain('the solo plugin');
  expect(html).not.toContain('id="needed-by-title"');
});
