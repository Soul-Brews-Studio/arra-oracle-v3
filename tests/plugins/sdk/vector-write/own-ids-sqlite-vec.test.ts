/** #3388: on a real sqlite-vec store each space adds, updates and deletes its own rowless vectors through host.vector; another space's are refused. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { ownIdsStory, realStore } from './_real-store.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('sqlite-vec: own ids are written, updated and deleted; a foreign id is refused; a race on a new id has one winner', async () => {
  const store = await realStore('sqlite-vec');
  await ownIdsStory(store, expect);
  await store.close();
});
