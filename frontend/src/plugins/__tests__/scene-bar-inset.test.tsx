// The scene title starts where page titles start, in both layouts: SceneBar's title slot uses PAGE_INSET (the column's
// --page-align / --page-gutter), not its own inline calc that knew only the centred header layout (grid review 2026-12-21).
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { PAGE_INSET } from '@ui-oracle/shared-ui';
import { SceneBar } from '../SceneBar';

const g = globalThis as Record<string, unknown>;
g.document ??= { documentElement: { dataset: {} } };

test('the title slot carries PAGE_INSET and no inline padding calc', () => {
  const html = renderToStaticMarkup(<SceneBar title={{ title: 'Map' }} />);
  const slot = html.match(/<div[^>]*data-scene-title[^>]*>/)?.[0] ?? '';
  expect(slot).toContain(PAGE_INSET);
  expect(slot).not.toContain('style=');
  expect(html).not.toContain('1200px) / 2');
});
