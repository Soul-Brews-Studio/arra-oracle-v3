// runSave: idle -> saving -> error with the saver's message; from error a retry is allowed.
import { expect, test } from 'bun:test';
import { runSave } from '../saveTraceFlow';
import { holder } from './kit';

test('a save that fails goes saving then error, and may be retried', async () => {
  const h = holder();
  await runSave(h.get, h.set, async () => { throw new Error('nope'); });
  expect(h.seen).toEqual([{ status: 'saving' }, { status: 'error', message: 'nope' }]);
  await runSave(h.get, h.set, async () => 'tr-2');
  expect(h.get()).toEqual({ status: 'saved', traceId: 'tr-2' });
});
