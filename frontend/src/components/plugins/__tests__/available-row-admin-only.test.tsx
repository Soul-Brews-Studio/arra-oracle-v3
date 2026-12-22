/** #3388: Install changes the whole store, so Studio shows it to an admin only (the route answers 403 to anyone else). */
import { expect, test } from 'bun:test';
import { available, render } from '../../../plugins/__tests__/deps-kit';
import { AvailableRow } from '../AvailableRow';

const plugin = available('solo');
const row = (admin: boolean) => render(<ul><AvailableRow plugin={plugin} listed={[plugin]} catalog={null} busy={false} admin={admin} onInstall={() => {}} /></ul>);

test('an admin sees the Install button', () => {
  expect(row(true)).toContain('<button');
});

test('anyone else sees the plugin and no button', () => {
  const markup = row(false);
  expect(markup).toContain('solo');
  expect(markup).not.toContain('<button');
});
