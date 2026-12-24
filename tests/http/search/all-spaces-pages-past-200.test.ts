// GET /api/search with X-Oracle-Tenant: * (#3299) fetched a pool of at most 200 hits from offset 0 and cut the page out
// of it, so offset 200 and beyond came back empty while `total` said there was more. The pool now reaches the page.
import { expect, test } from 'bun:test';
import { ask, EVERYTHING, insert, TERM } from '@tests/_support/all-spaces-kit.ts';

for (let i = 0; i < 240; i++) insert(`deep-${i}`, 'cedar', `ψ/memory/deep-${i}.md`, Date.UTC(2026, 0, 1) + i);

test('all-spaces search pages past 200: every hit once, none missing', async () => {
  const first = await ask(`/api/search?q=${TERM}&mode=fts&limit=50`, EVERYTHING);
  const total = first.body.total;
  expect(total).toBe(258);
  const seen: string[] = [];
  for (let offset = 0; offset < total; offset += 50) {
    const { status, body } = await ask(`/api/search?q=${TERM}&mode=fts&limit=50&offset=${offset}`, EVERYTHING);
    expect(status).toBe(200);
    expect(body.results.length).toBe(Math.min(50, total - offset));
    seen.push(...body.results.map((hit: { id: string }) => hit.id));
  }
  expect(new Set(seen).size).toBe(total);
});
