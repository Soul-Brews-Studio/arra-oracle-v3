import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
beforeAll(async () => {
  h = await tierHarness('counts');
  app = (await import('@/routes/tiers/routes.gen.ts')).default;
});
afterAll(() => h.restore());

test('GET /api/tiers/counts counts rows per tier, lists empty tiers as 0, and sums to the document count', async () => {
  const empty = await json(await app.handle(new Request('http://local/api/tiers/counts')));
  expect(empty).toEqual({ counts: { resonance: 0, principle: 0, memory: 0, learning: 0, retro: 0, dream: 0, bible: 0, experience: 0, religion: 0, inbox: 0, handoff: 0, archive: 0 }, superseded: 0 });

  h.addDoc({ id: 'a1', sourceFile: 'ψ/a.md', tier: 'resonance' });
  h.addDoc({ id: 'a2', sourceFile: 'ψ/a.md', tier: 'resonance' });
  h.addDoc({ id: 'b1', sourceFile: 'ψ/b.md', tier: 'learning' });
  h.addDoc({ id: 'c1', sourceFile: 'ψ/c.md', tier: 'retro', supersededBy: 'b1' });
  h.addDoc({ id: 'd1', sourceFile: 'ψ/d.md', tier: 'gone-tier' });

  const res = await app.handle(new Request('http://local/api/tiers/counts'));
  const body = await json(res);
  expect(res.status).toBe(200);
  expect(body.counts).toMatchObject({ resonance: 2, learning: 1, retro: 1, principle: 0, 'gone-tier': 1 });
  expect(body.superseded).toBe(1);
  const total = (h.sqlite.prepare('SELECT COUNT(*) n FROM oracle_documents').get() as { n: number }).n;
  expect(Object.values(body.counts as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(total);
});
