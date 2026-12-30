/** #3164: after an install the note shows what the server answered: `added`, `off` and its `warning`. */
import { afterEach, expect, test } from 'bun:test';
import { calls, hangUp, part, render, serve, text } from '../../../plugins/__tests__/deps-kit';
import { installAvailable } from '../../../plugins/available';
import { InstallResult } from '../InstallResult';

afterEach(hangUp);

/** POST /api/plugins/install as src/routes/plugins/install.ts answers it. */
const answered = (json: Record<string, unknown>) => serve((call) => (call.path === '/api/plugins/install' ? { json } : undefined));

test('added, off and the warning are shown, each name linked to its plugin page', async () => {
  answered({
    ok: true, name: 'atlas', version: '26.12.20', dir: '/plugins/atlas', enabled: false, reloaded: true,
    added: [
      { name: 'tiles', version: '26.12.1', dir: '/plugins/tiles', enabled: false, source: 'example/tiles' },
      { name: 'geo', dir: '/plugins/geo', enabled: false, source: 'example/geo' },
    ],
    off: ['sessions'],
    next: 'turn it on with oracle_plugin_set { name: "atlas", enabled: true } (and what it needs: tiles, geo)',
    warning: 'sessions is installed but off: atlas stays degraded until it is turned on',
  });
  const result = await installAvailable('example/atlas');
  expect(calls[0]).toEqual({ method: 'POST', path: '/api/plugins/install', body: { source: 'example/atlas' } });

  const html = render(<InstallResult result={result} />);
  expect(text(html)).toStartWith('atlas is installed and off: turn it on in the Installed tab');
  expect(text(part(html, 'p', 'data-install-added'))).toBe('Also installed, because it needs them: tiles 26.12.1 geo');
  expect(text(part(html, 'p', 'data-install-off'))).toBe('It also needs these, which are off: sessions off');
  expect(text(part(html, 'p', 'data-install-warning'))).toBe('warning sessions is installed but off: atlas stays degraded until it is turned on');
  for (const name of ['tiles', 'geo', 'sessions']) expect(html).toContain(`href="/plugins/${name}"`);
  // off and the warning are badges with words, not a colour alone
  expect(part(html, 'p', 'data-install-off')).toContain('data-tone="warn"');
  expect(part(html, 'p', 'data-install-warning')).toContain('data-tone="warn"');
});

test('an install that brought nothing along is the one line it always was', async () => {
  answered({ ok: true, name: 'solo', dir: '/plugins/solo', enabled: false, added: [], off: [], reloaded: true });
  const html = render(<InstallResult result={await installAvailable('example/solo')} />);
  expect(text(html)).toBe('solo is installed and off: turn it on in the Installed tab');
});

test('an answer from a server older than dependencies (no added, no off) still reads as installed', async () => {
  answered({ ok: true, name: 'solo', dir: '/plugins/solo', enabled: true });
  const result = await installAvailable('example/solo');
  expect(result).toEqual({ name: 'solo', enabled: true, added: [], off: [] });
  expect(text(render(<InstallResult result={result} />))).toBe('solo is installed');
});
