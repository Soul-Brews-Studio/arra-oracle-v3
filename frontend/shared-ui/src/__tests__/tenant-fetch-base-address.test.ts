/** #3388: a relative URL goes where the document's base address points, so that is the address it is judged by. */
import { expect, test } from 'bun:test';
import { ask, BOTH, NOTHING, PAGE, signIn } from './tenant-fetch-env';

const g = globalThis as Record<string, unknown>;

test('a page whose base address is another site sends a relative /api URL there, with nothing', async () => {
  signIn();
  g.document = { baseURI: 'https://other-site.example/app/' };
  try {
    expect(await ask('/api/list')).toEqual(NOTHING);
    expect(await ask(`${PAGE}/api/list`)).toEqual(BOTH);
  } finally { delete g.document; }
});

test('a base address on the page\'s own site changes nothing', async () => {
  signIn();
  g.document = { baseURI: `${PAGE}/tools/` };
  try { expect(await ask('/api/list')).toEqual(BOTH); } finally { delete g.document; }
});
