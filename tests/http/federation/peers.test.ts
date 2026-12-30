// GET /api/federation/peers (#3170 step 4): per peer, the tiers shared with it and their note counts, plus its last
// peer:<name> calls from the audit log. white (paired) sees tier A and the open tier; neo (only audited) the open tier.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from '../tiers/_harness.ts';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
const patch = (key: string, body: unknown) => new Request(`http://local/api/tiers/${key}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
beforeAll(async () => {
  h = await tierHarness('federation-peers');
  const tiers = (await import('@/routes/tiers/routes.gen.ts')).default;
  expect((await tiers.handle(patch('tier-a', { label: 'Tier A', shared: ['white'] }))).status).toBe(200);
  expect((await tiers.handle(patch('open', { label: 'Open', shared: true }))).status).toBe(200);
  app = (await import('@/routes/federation/routes.gen.ts')).default;
});
afterAll(() => { resetPeerTokens(); h.restore(); });

test('each peer gets its shared tiers with note counts and its newest peer calls first', async () => {
  h.addDoc({ id: 'a1', sourceFile: 'ψ/a1.md', tier: 'tier-a' });
  h.addDoc({ id: 'a2', sourceFile: 'ψ/a2.md', tier: 'tier-a' });
  h.addDoc({ id: 'o1', sourceFile: 'ψ/o1.md', tier: 'open' });
  registerPeerToken('white', 'w'.repeat(40), null);
  const audit = h.sqlite.prepare('INSERT INTO audit_log (who, what, "when", request_id) VALUES (?, ?, ?, NULL)');
  audit.run('peer:neo', JSON.stringify({ type: 'peer.call', tool: 'oracle_search', interface: ['arra.search/1'], args_sha256: 'x' }), 1000);
  audit.run('peer:white', JSON.stringify({ type: 'peer.call', tool: 'oracle_tiers', interface: ['arra.tiers/1'] }), 2000);
  audit.run('peer:white', 'INSERT INTO notes VALUES (?)', 2500); // a write row, not a peer call
  audit.run('peer:white', JSON.stringify({ type: 'peer.call', tool: 'oracle_search', interface: ['arra.search/1'] }), 3000);
  audit.run('mcp', JSON.stringify({ type: 'peer.call', tool: 'x' }), 4000);

  const res = await app.handle(new Request('http://local/api/federation/peers'));
  expect(res.status).toBe(200);
  const body = await json(res);
  expect(body.everyone).toEqual([{ key: 'open', label: 'Open', color: '#888888', count: 1, to: 'all' }]);
  const [neo, white] = body.peers;
  expect(neo).toMatchObject({ name: 'neo', paired: false, notes: 1, tiers: [{ key: 'open', count: 1 }] });
  expect(neo.calls).toEqual([{ at: 1000, tool: 'oracle_search', interface: ['arra.search/1'] }]);
  expect(white).toMatchObject({ name: 'white', paired: true, expiresAt: null, notes: 3 });
  expect(white.tiers.map((t: { key: string; to: string; count: number }) => `${t.key}:${t.to}:${t.count}`).sort()).toEqual(['open:all:1', 'tier-a:named:2']);
  expect(white.calls.map((c: { tool: string }) => c.tool)).toEqual(['oracle_search', 'oracle_tiers']);
  expect(JSON.stringify(body)).not.toContain('w'.repeat(40));
});
