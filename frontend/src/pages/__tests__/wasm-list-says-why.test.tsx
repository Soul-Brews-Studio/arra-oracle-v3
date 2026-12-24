// The list of WASM modules could not be read: that is not "No plugins installed yet."
import { answers, mount } from './trouble-kit';
import { expect, test } from 'bun:test';
import { WasmPlugins } from '../../components/plugins/WasmPlugins';

test('the reason, then the empty list when it is one', async () => {
  const page = await mount(<WasmPlugins />);
  expect(page.text()).toContain('–Could not load'); // no count beside the reason, not even a 0
  expect(page.text()).toContain('/api/plugins returned 503: made-up trouble');
  expect(page.text()).not.toContain('No plugins installed yet.');
  answers['/api/plugins'] = () => Response.json({ plugins: [] });
  await page.press('Load it again');
  expect(page.text()).toContain('No plugins installed yet.');
  expect(page.text()).not.toContain('made-up trouble');
  await page.unmount();
});
