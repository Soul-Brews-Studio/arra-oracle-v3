// A server older than the machine block sends none: the chip keeps today's text, exactly, and offers nothing new.
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { hostLabel } from '../host';
import { registerCatalog } from '../i18n';
import { HostPickerView } from '../components/AppHeader/HostPicker';
import en from '../../../src/locales/en.json';

registerCatalog('en', en);

test('without a machine the chip is the address alone: no name, no quiet span, no tooltip line, no link', () => {
  const markup = renderToStaticMarkup(<HostPickerView machine={null} pageHostname="localhost" />);
  expect(markup).toContain(`<span class="max-w-[220px] truncate">${hostLabel()}</span>`);
  expect(markup).not.toContain('font-semibold');
  expect(markup).not.toContain('opacity-60');
  expect(markup).not.toContain('On the tailnet');
  expect(markup).not.toContain('<a ');
  expect(markup).toContain(`title="Click to change host. Currently: ${hostLabel()}"`);
});
