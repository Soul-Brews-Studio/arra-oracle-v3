// SubNav sticks under the header's real height (--app-header-h), not a literal 92px: the measured header bottom
// was 104 / 144 / 155 px (grid review 2026-12-21).
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { SubNav } from '../SubNav';

test('SubNav sticks at top: var(--app-header-h)', () => {
  const html = renderToStaticMarkup(<MemoryRouter><SubNav items={[{ path: '/a', label: 'A' }]} /></MemoryRouter>);
  expect(html).toContain('top-[var(--app-header-h');
  expect(html).not.toContain('top-[92px]');
});
