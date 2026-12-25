/** #3388: a page with no http(s) origin (a file opened from disk) has no "own server": only the API host gets the token. */
import { expect, test } from 'bun:test';
import { API, ask, BOTH, NOTHING, pageAt, signIn } from './tenant-fetch-env';

test('from a file page, a file URL gets nothing and the API host still gets both', async () => {
  signIn();
  pageAt('file:///Users/someone/studio/index.html');
  expect(await ask('/api/list')).toEqual(NOTHING);
  expect(await ask('file:///api/list')).toEqual(NOTHING);
  expect(await ask(`${API}/api/list`)).toEqual(BOTH);
});
