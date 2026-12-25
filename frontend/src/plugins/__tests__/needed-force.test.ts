/** #3164: "Turn off anyway" repeats the refused request with force: true. */
import { afterEach, expect, test } from 'bun:test';
import { calls, hangUp, serve, t } from './deps-kit';
import { dialog, needing, posts, refusal } from './needed-kit';
import { changeOrForce } from '../needed';

afterEach(hangUp);

test('the forced action sends the same change again with force: true, and the change goes through', async () => {
  serve(needing('viz-data', ['views']));
  const { opened, ask } = dialog(true);
  const result = await changeOrForce('viz-data', { enabled: false }, t, ask);
  expect(posts(calls)).toEqual([
    { method: 'POST', path: '/api/plugins/catalog/viz-data', body: { enabled: false } },
    { method: 'POST', path: '/api/plugins/catalog/viz-data', body: { enabled: false, force: true } },
  ]);
  expect(opened).toHaveLength(1);
  expect(result).toMatchObject({ alsoOff: ['views'], alsoOn: [] });
  // the pages follow: the catalog and the menu are read again after the forced change
  expect(calls.slice(2).map((call) => `${call.method} ${call.path}`).sort()).toEqual(['GET /api/menu/nav', 'GET /api/plugins', 'GET /api/plugins/catalog']);
});

test('a forced request the server still refuses is the error: the dialog is not opened twice', async () => {
  serve((call) => (call.method === 'POST' ? refusal('viz-data', ['views']) : undefined));
  const { opened, ask } = dialog(true);
  await expect(changeOrForce('viz-data', { enabled: false }, t, ask)).rejects.toThrow('viz-data is needed by views');
  expect(opened).toHaveLength(1);
  expect(posts(calls)).toHaveLength(2);
});
