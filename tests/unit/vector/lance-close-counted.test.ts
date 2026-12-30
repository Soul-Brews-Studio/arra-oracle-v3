// Every method of the adapter that touches the handle is counted, so a close waits for it. A new method must be put on one
// of the two lists here: an uncounted one that uses the handle brings the segfault back without a sound.
import { expect, test } from 'bun:test';
import { HANDLE_METHODS, LanceDBAdapter } from '@/vector/adapters/lancedb.ts';

/** These go to the handle only through counted methods, or are called only by them. */
const THROUGH_OTHERS = ['constructor', 'close', 'maybeCleanupVersions', 'getStats', 'getCollectionInfo', 'checkoutLatest', 'openTableIfExists', 'cleanupKey'];

test('each method of the LanceDB adapter is counted, or known to go through one that is', () => {
  const methods = Object.getOwnPropertyNames(LanceDBAdapter.prototype);
  expect(methods.filter((name) => !HANDLE_METHODS.includes(name) && !THROUGH_OTHERS.includes(name))).toEqual([]);
  expect([...HANDLE_METHODS, ...THROUGH_OTHERS].filter((name) => !methods.includes(name))).toEqual([]);
});
