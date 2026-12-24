/** Where a plugin page's module may be: a path of the server that may run script here, or of Studio's own build. */
import { expect, test } from 'bun:test';

const PAGE = 'http://localhost:47778';
const OTHER = 'https://oracle.example';
const data = new Map([['arra-server-keys', 'done'], ['arra-server', OTHER]]);
let listed = '';
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: () => {}, removeItem: () => {} },
  window: { location: { origin: PAGE, hostname: 'localhost', port: '47778', protocol: 'http:', search: '', href: `${PAGE}/` }, addEventListener: () => {}, removeEventListener: () => {}, fetch: async () => new Response() },
  document: { documentElement: { dataset: {} }, querySelector: (s: string) => (s === 'meta[name="arra-script-origins"]' ? { content: listed } : null) },
});
const { pluginAsset, importPluginModule } = await import('../plugin-script');

test('the build\'s own modules load from the page\'s server', () => {
  expect(pluginAsset('/plugins/cube.mjs')).toBe(`${PAGE}/plugins/cube.mjs`);
});

test('a server the person said yes to gives data, not script, until the serving arra lists it', async () => {
  expect(() => pluginAsset('/api/plugins/tea/ui/page.mjs')).toThrow(`ARRA_PLUGIN_SCRIPT_ORIGINS=${OTHER}`);
  expect(importPluginModule('/api/plugins/tea/ui/page.mjs')).rejects.toThrow('does not run plugin pages');
  listed = `https://third.example ${OTHER}`;
  expect(pluginAsset('/api/plugins/tea/ui/page.mjs')).toBe(`${OTHER}/api/plugins/tea/ui/page.mjs`);
  listed = '';
});

test('an address with a server in it, and a path that leaves its folder, are refused, listed or not', () => {
  listed = OTHER;
  for (const path of [`${OTHER}/api/x.mjs`, '//oracle.example/api/x.mjs', '/\\oracle.example/api/x.mjs', 'data:text/javascript,1', 'blob:x', 'api/x.mjs', '/x.mjs', '/api/../x.mjs', '/plugins/%2e%2e/x.mjs', ' /api/x.mjs', '']) {
    expect(() => pluginAsset(path), path).toThrow('not a path of a plugin page');
  }
  listed = '';
});
