/** #3388: a relative URL goes where the document's base address points, so that is the address it is judged by. */
import { expect, test } from 'bun:test';
import { API, ask, BOTH, NOTHING, signIn } from './tenant-fetch-env';

const g = globalThis as Record<string, unknown>;

test('a page whose base address is another site sends a relative /api URL there, with nothing', async () => {
  signIn();
  g.document = { baseURI: 'https://other-site.example/app/' };
  try {
    expect(await ask('/api/list')).toEqual(NOTHING);
    expect(await ask(`${API}/api/list`)).toEqual(BOTH);
  } finally { delete g.document; }
});

test('a base address on the arra server sends a relative /api URL there, with both', async () => {
  signIn();
  g.document = { baseURI: `${API}/tools/` };
  try { expect(await ask('/api/list')).toEqual(BOTH); } finally { delete g.document; }
});
