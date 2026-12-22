/** #3388: the plugin indexes are store-wide, so a non-admin sees the list and no Remove, Add or Restore control. */
import { expect, test } from 'bun:test';
import { render } from '../../../plugins/__tests__/deps-kit';
import { IndexStatus } from '../IndexStatus';
import type { AvailableIndex } from '../../../plugins/available';

const index = { name: 'fleet', url: 'https://example.invalid/index.json', source: 'file', from: 'network', count: 2, private: false, warnings: [] } as unknown as AvailableIndex;
const draw = (admin: boolean) => render(<IndexStatus indexes={[index]} admin={admin} onChanged={async () => {}} onNote={() => {}} onError={() => {}} />);

test('an admin sees Remove and the add form', () => {
  const markup = draw(true);
  expect(markup).toContain('<button');
  expect(markup).toContain('<form');
});

test('anyone else sees the index and no control', () => {
  const markup = draw(false);
  expect(markup).toContain('fleet');
  expect(markup).not.toContain('<button');
  expect(markup).not.toContain('<form');
});
