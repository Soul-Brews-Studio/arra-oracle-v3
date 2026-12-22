// A refused tier save shows every reason the server gave (#3432), not only "invalid tiers".
import { afterEach, expect, test } from 'bun:test';
import { tiersClient } from '../../../api/tiers';

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

test('errors[] is in the message', async () => {
  globalThis.fetch = (async () => Response.json({ error: 'invalid tiers', errors: ['tool.verb is taken'] }, { status: 400 })) as unknown as typeof fetch;
  await expect(tiersClient.saveTiers([], { superseded: { enabled: true } }, false)).rejects.toThrow('tool.verb is taken');
});
