/** A collection key containing the per-space manifest separator is refused at config write (#3383). */
import { expect, test } from 'bun:test';
import { applyVectorConfigUpdate, generateDefaultConfig } from '@/vector/config.ts';

test("collection key 'nomic#tenant:cedar' is rejected, a plain '@' key is accepted", () => {
  expect(() => applyVectorConfigUpdate(generateDefaultConfig(), { collections: { 'nomic#tenant:cedar': {} } } as any)).toThrow(/reserved/);
  expect(() => applyVectorConfigUpdate(generateDefaultConfig(), { collections: { 'nomic@cedar': {} } } as any)).not.toThrow();
});
