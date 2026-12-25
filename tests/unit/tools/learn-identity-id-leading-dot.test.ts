// The plugin SDK's learn identity: a chosen id that starts with a dot is said to be an invalid id, by that name, and not
// as a fault of a sourceFile the caller never named.
import { expect, test } from 'bun:test';
import { resolveLearnIdentity } from '@/tools/learn-identity.ts';

test.each(['.foo', '.git', '.', '..', '...'])('id %p throws Invalid learning id', (id) => {
  expect(() => resolveLearnIdentity({ id }, () => 'fresh', () => false)).toThrow('Invalid learning id');
});
