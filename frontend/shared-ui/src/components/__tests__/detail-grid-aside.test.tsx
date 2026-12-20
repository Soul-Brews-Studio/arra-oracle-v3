import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { DetailGrid } from '../DetailGrid';

test('with an aside: two-column class, aside marker and width variable', () => {
  const html = renderToStaticMarkup(<DetailGrid main={<p>m</p>} aside={<p>a</p>} />);
  expect(html).toContain('data-detail-grid');
  expect(html).toContain('data-detail-aside');
  expect(html).toContain('lg:grid-cols-[minmax(0,1fr)_var(--detail-aside)]');
  expect(html).toContain('--detail-aside:380px');
});

test('custom asideWidth and stickyTop reach the style', () => {
  const html = renderToStaticMarkup(<DetailGrid main={<p>m</p>} aside={<p>a</p>} asideWidth={420} stickyTop={24} />);
  expect(html).toContain('--detail-aside:420px');
  expect(html).toContain('--detail-sticky:24px');
});
