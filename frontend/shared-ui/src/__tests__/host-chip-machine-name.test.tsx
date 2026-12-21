// Nat 2026-12-21: the host chip shows the MACHINE NAME first, the address after it in a quieter style, and the
// tailnet URL in its tooltip when the server knows it.
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { hostLabel } from '../host';
import { registerCatalog } from '../i18n';
import { HostPickerView } from '../components/AppHeader/HostPicker';
import en from '../../../src/locales/en.json';

registerCatalog('en', en);
const html = (tailnet: string | null) => renderToStaticMarkup(<HostPickerView machine={{ name: 'm5', tailnet }} pageHostname="m5.example" />);

test('the machine name comes first, bold, and the address follows it, quieter', () => {
  const markup = html(null);
  expect(markup).toContain('<span class="font-semibold">m5</span>');
  expect(markup).toContain(`<span class="font-normal opacity-60">${hostLabel()}</span>`);
  expect(markup).toContain(`>m5</span> <span class="font-normal opacity-60">`);   // name, then address, in that order
});

test('the tooltip carries the full tailnet URL (with the port) when it is known, and no tailnet line when it is not', () => {
  expect(html('m5.tail1234.ts.net')).toContain('On the tailnet: https://m5.tail1234.ts.net:47778');
  expect(html(null)).not.toContain('On the tailnet');
});
