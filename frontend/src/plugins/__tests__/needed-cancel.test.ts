/** #3164: Cancel in the "needed by" dialog changes nothing. */
import { afterEach, expect, test } from 'bun:test';
import { calls, hangUp, serve, t } from './deps-kit';
import { dialog, needing } from './needed-kit';
import { changeOrForce } from '../needed';

afterEach(hangUp);

test('cancel sends nothing more: the one refused request, no forced one, no reload, and nothing to report', async () => {
  serve(needing('viz-data', ['views', 'brain-view']));
  const { opened, ask } = dialog(false);
  const result = await changeOrForce('viz-data', { enabled: false }, t, ask);
  expect(opened).toHaveLength(1);
  expect(result).toBeNull();
  expect(calls).toEqual([{ method: 'POST', path: '/api/plugins/catalog/viz-data', body: { enabled: false } }]);
});
