// runSave: idle -> saving -> saved with the id the saver returned.
import { expect, test } from 'bun:test';
import { runSave } from '../saveTraceFlow';
import { holder } from './kit';

test('a save that succeeds goes saving then saved', async () => {
  const h = holder();
  await runSave(h.get, h.set, async () => 'tr-1');
  expect(h.seen).toEqual([{ status: 'saving' }, { status: 'saved', traceId: 'tr-1' }]);
});
