// #3388: the mark "this request may not create its space" (src/middleware/space-create-context.ts) that the plugin host reads before it stores.
import { expect, test } from 'bun:test';
import { assertSpaceTakesWrite, newSpaceWriteReason, withNewSpaceRefused } from '@/middleware/space-create-context.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

test('no mark: nothing is refused (the operator\'s own processes have no request)', () => {
  expect(newSpaceWriteReason('ghost')).toBeNull();
  expect(() => runWithTenant('ghost', () => assertSpaceTakesWrite('a store'))).not.toThrow();
});

test('inside the mark a store under that space is refused, in any case of its id, also after an await', async () => {
  await withNewSpaceRefused('Ghost', 'no such space', async () => {
    await Promise.resolve();
    expect(newSpaceWriteReason('ghost')).toBe('no such space');
    expect(newSpaceWriteReason('GHOST')).toBe('no such space');
    expect(() => runWithTenant('ghost', () => assertSpaceTakesWrite('host.documents.put'))).toThrow('host.documents.put is refused: no such space');
  });
});

test('the mark names one space: the default space and other spaces are not refused', () => {
  withNewSpaceRefused('ghost', 'no such space', () => {
    expect(newSpaceWriteReason('default')).toBeNull();
    expect(newSpaceWriteReason('cedar')).toBeNull();
    expect(() => runWithTenant(undefined, () => assertSpaceTakesWrite('a store'))).not.toThrow();
  });
});

test('the mark ends with its request', () => {
  withNewSpaceRefused('ghost', 'no such space', () => undefined);
  expect(newSpaceWriteReason('ghost')).toBeNull();
});
