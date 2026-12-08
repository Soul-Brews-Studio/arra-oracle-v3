// #3135: a path nobody moved keeps the generic 404, with or without entries in the table.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { ENTRY, get, movedApp } from './fixture.ts';

let ctx: Awaited<ReturnType<typeof movedApp>>;
beforeAll(async () => { ctx = await movedApp(false); });
afterAll(() => ctx.cleanup());

describe('unknown path', () => {
  test('plain 404 with details, whatever the table holds', async () => {
    for (const entries of [{}, ENTRY]) {
      await withMoved(entries, async () => {
        const res = await get(ctx.app, '/api/nobody-moved-this');
        expect(res.status).toBe(404);
        const body = await res.json() as { error: string; details: { path: string } };
        expect(body.error).toBe('Not Found');
        expect(body.details.path).toBe('/api/nobody-moved-this');
      });
    }
  });
});
