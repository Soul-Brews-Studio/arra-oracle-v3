/** #3164: only the "others need it" refusal opens the dialog; every other answer behaves as before. */
import { afterEach, expect, test } from 'bun:test';
import { calls, hangUp, serve, t } from './deps-kit';
import { dialog, posts } from './needed-kit';
import { changeOrForce } from '../needed';

afterEach(hangUp);

test('a refusal that names no dependents opens no dialog: the server message is the error', async () => {
  const { opened, ask } = dialog(true);
  serve((call) => (call.method === 'POST' ? { status: 400, json: { error: 'search is required and cannot be turned off' } } : undefined));
  await expect(changeOrForce('search', { enabled: false }, t, ask)).rejects.toThrow('search is required and cannot be turned off');
  serve((call) => (call.method === 'POST' ? { status: 409, json: { error: 'another conflict', dependents: [] } } : undefined));
  await expect(changeOrForce('search', { enabled: false }, t, ask)).rejects.toThrow('another conflict');
  expect(opened).toEqual([]);
  expect(posts(calls)).toHaveLength(1);   // the 409 was not sent again with force
});

test('a change the server accepts opens no dialog and is sent once, without force', async () => {
  const { opened, ask } = dialog(true);
  serve((call) => (call.method === 'POST' ? { json: { ok: true, alsoOff: [], alsoOn: ['views'], restart: 'its routes and jobs follow at the next restart' } } : undefined));
  const result = await changeOrForce('viz-data', { enabled: true }, t, ask);
  expect(opened).toEqual([]);
  expect(posts(calls)).toEqual([{ method: 'POST', path: '/api/plugins/catalog/viz-data', body: { enabled: true } }]);
  expect(result).toEqual({ restart: 'its routes and jobs follow at the next restart', alsoOff: [], alsoOn: ['views'] });
});
