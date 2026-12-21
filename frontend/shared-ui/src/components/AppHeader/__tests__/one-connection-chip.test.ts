/** One chip for the connection: status dot + machine name; address, change host and Disconnect live in its menu (Nat 2026-12-21). */
import '../../AppSidebar/__tests__/env';
import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerCatalog, setLocale } from '../../../i18n';
import en from '../../../../../src/locales/en.json';
import { HostPickerView } from '../HostPicker';

registerCatalog('en', en as Record<string, string>);
setLocale('en');
const machine = { name: 'box-one', tailnet: null } as never;
const draw = (open: boolean) => renderToStaticMarkup(createElement(HostPickerView, { machine, pageHostname: 'x', status: 'live', open }));

test('closed: one button with the live dot and the name, no Disconnect on the bar', () => {
  const html = draw(false);
  expect(html).toContain('box-one');
  expect(html).toContain('bg-emerald-400');
  expect(html).not.toContain('>Disconnect<');
});

test('open: the menu holds change host and Disconnect', () => {
  const html = draw(true);
  expect(html).toContain('role="menu"');
  expect(html).toContain('>Disconnect<');
  expect(html).toContain('>Change Oracle host<');
});

test('the header and the sidebar no longer draw a separate live pill beside it', () => {
  const header = readFileSync(join(import.meta.dir, '..', 'AppHeader.tsx'), 'utf8');
  expect(header).not.toMatch(/<HostPicker \/>\s*<BackendChip/);
  expect(readFileSync(join(import.meta.dir, '..', '..', '..', '..', '..', 'src', 'components', 'StudioShell.tsx'), 'utf8')).toContain('<HostPicker ping={ping} up />');
});

test('in the sidebar the menu opens upward from the left edge, in the header downward from the right', () => {
  const up = renderToStaticMarkup(createElement(HostPickerView, { machine, pageHostname: 'x', status: 'live', open: true, up: true }));
  expect(up).toContain('left-0 bottom-[calc(100%+6px)]');
  expect(draw(true)).toContain('right-0 top-[calc(100%+6px)]');
});
