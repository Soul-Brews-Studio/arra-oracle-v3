// Nat 2026-12-21: the chip shows the MACHINE NAME; the address (the tailnet URL when the server knows it) is in its menu.
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { hostLabel } from '../host';
import { registerCatalog } from '../i18n';
import { HostPickerView } from '../components/AppHeader/HostPicker';
import en from '../../../src/locales/en.json';

registerCatalog('en', en);
const html = (tailnet: string | null, open = false) => renderToStaticMarkup(<HostPickerView machine={{ name: 'm5', tailnet }} pageHostname="m5.example" open={open} />);

test('the closed chip shows the machine name only', () => {
  const markup = html(null);
  expect(markup).toContain('<span class="max-w-[180px] truncate font-semibold">m5</span>');
  expect(markup).not.toContain(hostLabel());
});

test('the menu shows the full tailnet URL (with the port) when it is known, else the address', () => {
  expect(html('m5.tail1234.ts.net', true)).toContain('https://m5.tail1234.ts.net:47778');
  expect(html(null, true)).toContain(hostLabel());
});
