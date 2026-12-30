// "Open by name" is offered only on a page opened on this machine by its loopback name, and only when the server
// knows its tailnet name: anywhere else the page already is, or cannot become, the name.
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerCatalog } from '../i18n';
import { HostPickerView } from '../components/AppHeader/HostPicker';
import en from '../../../src/locales/en.json';

registerCatalog('en', en);
const link = (tailnet: string | null, pageHostname: string) =>
  /<a [^>]*href="([^"]*)"[^>]*>Open by name<\/a>/.exec(renderToStaticMarkup(<HostPickerView machine={{ name: 'm5', tailnet }} pageHostname={pageHostname} open />))?.[1] ?? null;

test('on localhost and 127.0.0.1 with a tailnet name, the link points at https://<tailnet>:<port>', () => {
  expect(link('m5.tail1234.ts.net', 'localhost')).toBe('https://m5.tail1234.ts.net:47778');
  expect(link('m5.tail1234.ts.net', '127.0.0.1')).toBe('https://m5.tail1234.ts.net:47778');
});

test('no link on localhost without a tailnet name', () => {
  expect(link(null, 'localhost')).toBeNull();
});

test('no link on a page opened by the tailnet name, a LAN name or any other host', () => {
  for (const host of ['m5.tail1234.ts.net', 'm5.local', '192.168.1.20', 'studio.example.com']) expect(link('m5.tail1234.ts.net', host), host).toBeNull();
});
