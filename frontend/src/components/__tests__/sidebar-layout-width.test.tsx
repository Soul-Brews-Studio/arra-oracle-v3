import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { SidebarLayout } from '../SidebarLayout';

const render = (width?: 'wide') =>
  renderToStaticMarkup(
    <MemoryRouter>
      <SidebarLayout filters={[]} width={width}><p>x</p></SidebarLayout>
    </MemoryRouter>,
  );

test('default width keeps the 900px reading cap', () => {
  expect(render()).toContain('max-width:900px');
});

test('width="wide" reaches PageShell: no 900px cap', () => {
  const html = render('wide');
  expect(html).not.toContain('max-width:900px');
  expect(html).toContain('data-page-column');
});
