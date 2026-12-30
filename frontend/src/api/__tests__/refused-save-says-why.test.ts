// A save that the server keeps for its owner: the menu editor, the tiers and the content types get the server's sentence, which their page shows.
import { afterEach, expect, test } from 'bun:test';
import { contentTypesClient } from '../content-types';
import { saveNav } from '../menu-nav';
import { tiersClient } from '../tiers';

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
const WHY = 'Admins only. Send the master token as a Bearer, or sign in through Tailscale as an admin.';

for (const [what, save] of [
  ['menu', () => saveNav({ reset: true })], ['tiers', () => tiersClient.saveTiers([], { superseded: { enabled: true } }, false)], ['re-sort', () => tiersClient.resolve(false)],
  ['type', () => contentTypesClient.save('decision', {} as never)], ['type switch', () => contentTypesClient.setEnabled('decision', false)],
] as const) test(`${what}: 401 and 403 say why`, async () => {
  for (const status of [401, 403]) {
    globalThis.fetch = (async () => Response.json({ error: WHY }, { status })) as unknown as typeof fetch;
    await expect(save()).rejects.toThrow(WHY);
  }
});
