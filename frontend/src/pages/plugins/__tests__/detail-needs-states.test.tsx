/** #3164: a plugin's page lists what it needs, each with the range written for it and whether it is present, off or missing. */
import { afterEach, expect, test } from 'bun:test';
import { detail, hangUp, part, plugin, seed, text } from './detail-kit';

afterEach(hangUp);

test('Needs: every dependency with its range and its state, as words in a badge', async () => {
  await seed(
    plugin('atlas', { depends: ['viz-data', 'sessions', 'ghost'], dependRanges: { sessions: '>=26.12.8', ghost: '^1.2.0' } }),
    plugin('viz-data', { tier: 'core', source: 'builtin', required: true }),
    plugin('sessions', { enabled: false, why: 'turned off' }),
  );
  const html = detail('atlas');
  const row = (name: string) => part(html, 'li', `data-need="${name}"`);

  expect(html).toContain('<h2 id="needs-title"');
  expect(text(part(html, 'h2', 'id="needs-title"'))).toBe('Needs');
  expect(text(row('viz-data'))).toBe('viz-data any version present');
  expect(text(row('sessions'))).toBe('sessions >=26.12.8 off');
  expect(text(row('ghost'))).toBe('ghost ^1.2.0 missing');
  // the state is a badge with its own tone, never the tone alone
  expect(row('viz-data')).toContain('data-tone="ok"');
  expect(row('sessions')).toContain('data-tone="warn"');
  expect(row('ghost')).toContain('data-tone="bad"');
});

test('a dependency that exists links to its own page; a missing one has no page to link to', async () => {
  await seed(plugin('atlas', { depends: ['sessions', 'ghost'] }), plugin('sessions', { enabled: false }));
  const html = detail('atlas');
  expect(part(html, 'li', 'data-need="sessions"')).toContain('href="/plugins/sessions"');
  expect(part(html, 'li', 'data-need="ghost"')).not.toContain('href=');
});

test('the Needs card has a border on all four sides, no stripe', async () => {
  await seed(plugin('atlas', { depends: ['ghost'] }));
  const section = part(detail('atlas'), 'section', 'aria-labelledby="needs-title"');
  expect(section).toMatch(/<ul class="[^"]*\brounded-xl border border-border\b/);
  expect(section).not.toMatch(/\bborder-(l|r|t|b|s|e)-/);
});
