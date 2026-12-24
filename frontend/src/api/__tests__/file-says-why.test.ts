/** The file of a note: "not found" only when the server says so, and a settings write that failed is never "saved". */
import { afterEach, expect, test } from 'bun:test';
import { getFile, updateSettings } from '../oracle';

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
const answer = (make: () => Response) => { globalThis.fetch = (async () => make()) as unknown as typeof fetch; };

test('a file: its text, not found, or not read', async () => {
  answer(() => new Response('made-up text'));
  expect(await getFile('ψ/a.md')).toEqual({ content: 'made-up text' });
  answer(() => new Response('', { status: 404 }));
  expect(await getFile('ψ/a.md')).toEqual({ content: '', error: 'local file not found' });
  answer(() => Response.json({ error: 'made-up reason' }, { status: 400 }));
  expect(await getFile('ψ/a.md')).toEqual({ content: '', error: 'the file could not be read (400)' });
});

test('a settings write: the server\'s reason, or its status when it gives none', async () => {
  answer(() => Response.json({ error: 'made-up reason' }, { status: 403 }));
  expect((await updateSettings({ authEnabled: true })).error).toBe('made-up reason');
  answer(() => Response.json({}, { status: 500 }));
  expect((await updateSettings({ authEnabled: true })).error).toBe('/api/settings returned 500');
  answer(() => Response.json({ success: true, authEnabled: true }));
  expect((await updateSettings({ authEnabled: true })).error).toBeUndefined();
});
