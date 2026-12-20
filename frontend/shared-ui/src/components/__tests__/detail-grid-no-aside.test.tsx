import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { DetailGrid } from '../DetailGrid';

test('without an aside: one column, no aside cell, no two-column class', () => {
  for (const aside of [null, undefined]) {
    const html = renderToStaticMarkup(<DetailGrid main={<p>m</p>} aside={aside} />);
    expect(html).toContain('data-detail-grid');
    expect(html).not.toContain('data-detail-aside');
    expect(html).not.toContain('lg:grid-cols');
    expect(html).not.toContain('--detail-aside');
  }
});
