/** #3388: the on/off switch writes POST /api/plugins/catalog/:name (admin only), so a non-admin sees the state and no switch. */
import { expect, test } from 'bun:test';
import { render } from '../../plugins/__tests__/deps-kit';
import { PluginRow } from '../Plugins';
import type { CatalogPlugin } from '../../plugins/catalog';

const plugin = { name: 'solo', what: '', tier: 'extra', children: [], dependents: [], pageChains: [], config: {}, provides: [], surfaces: [], source: 'builtin', enabled: true } as unknown as CatalogPlugin;
const draw = (admin: boolean) => render(<ul><PluginRow plugin={plugin} busy={false} admin={admin} onToggle={() => {}} /></ul>);

test('an admin sees the switch', () => {
  expect(draw(true)).toContain('role="switch"');
});

test('anyone else sees the plugin and no switch', () => {
  const markup = draw(false);
  expect(markup).toContain('solo');
  expect(markup).not.toContain('role="switch"');
  expect(markup).toContain('data-admin-only');
});
