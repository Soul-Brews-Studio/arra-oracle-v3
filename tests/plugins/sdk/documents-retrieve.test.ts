/** host.documents.retrieve (#3136): the evidence step of the old POST /api/ask, asked for by name and answering 400s as data. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHost } from '@/plugins/sdk/host.ts';
import { hostRefusal } from '@/plugins/sdk/manifest.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => env.close());

const host = (needs: string[]) => createHost({ name: 'asker', version: '1', dir: '/tmp', config: {}, host: { needs } });

describe('host.documents.retrieve', () => {
  test('is there for `documents.retrieve` and for `documents`, and for nothing else', () => {
    expect(typeof host(['documents.retrieve']).documents?.retrieve).toBe('function');
    expect(typeof host(['documents']).documents?.retrieve).toBe('function');
    expect(host(['documents.search']).documents?.retrieve).toBeUndefined();
    expect(host(['db']).documents).toBeUndefined();
  });

  test('is a name this SDK knows, so a plugin asking for it is not refused', () => {
    expect(hostRefusal('asker', { needs: ['documents.retrieve'] }, '^0.2.0')).toBeUndefined();
    expect(hostRefusal('asker', { needs: ['documents.retreive'] }, '^0.2.0')).toContain('documents.retreive');
  });

  test('answers the results of the question, newest rules of the HTTP search, with a total', async () => {
    const out = await host(['documents.retrieve']).documents!.retrieve!({ q: 'widget', limit: 5 });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.results.map((r) => r.id)).toContain('doc-widget');
    expect(out.total).toBe(out.results.length);
    expect(out.asOf).toEqual({});
  });

  test('a bad model or a bad asOf is data, not a throw, and the model is checked first', async () => {
    const retrieve = host(['documents.retrieve']).documents!.retrieve!;
    expect(await retrieve({ q: 'widget', limit: 5, model: 'no-such-model' })).toEqual({ ok: false, status: 400, error: 'Unknown model: no-such-model' });
    expect(await retrieve({ q: 'widget', limit: 5, asOf: 'nope' })).toEqual({ ok: false, status: 400, error: 'Invalid asOf timestamp' });
    expect(await retrieve({ q: 'widget', limit: 5, model: 'no-such-model', asOf: 'nope' })).toMatchObject({ error: 'Unknown model: no-such-model' });
  });

  test('as of a time, the answer carries what the response echoes', async () => {
    const out = await host(['documents.retrieve']).documents!.retrieve!({ q: 'widget', limit: 5, asOf: '2099-01-01T00:00:00.000Z' });
    expect(out.ok && out.asOf).toMatchObject({ asOf: '2099-01-01T00:00:00.000Z', asOfSupportedEndpoints: expect.arrayContaining(['/api/ask']) });
  });

  test('as of a time before the document, it is filtered out and the total says so', async () => {
    const out = await host(['documents.retrieve']).documents!.retrieve!({ q: 'widget', limit: 5, asOf: '2000-01-01T00:00:00.000Z' });
    expect(out.ok && [out.results.length, out.total]).toEqual([0, 0]);
  });
});
