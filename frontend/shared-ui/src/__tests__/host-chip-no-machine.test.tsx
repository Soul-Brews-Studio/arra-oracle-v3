// A server older than the machine block sends none: the chip shows the address, and its menu offers no "Open by name".
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { hostLabel } from '../host';
import { registerCatalog } from '../i18n';
import { HostPickerView } from '../components/AppHeader/HostPicker';
import en from '../../../src/locales/en.json';

registerCatalog('en', en);

test('without a machine the chip is the address alone, and the open menu has no tailnet line and no link', () => {
  expect(renderToStaticMarkup(<HostPickerView machine={null} pageHostname="localhost" />)).toContain(`<span class="max-w-[180px] truncate font-semibold">${hostLabel()}</span>`);
  const open = renderToStaticMarkup(<HostPickerView machine={null} pageHostname="localhost" open />);
  expect(open).not.toContain('<a ');
  expect(open).toContain('>Disconnect<');
});
