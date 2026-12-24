// POST /api/arra/share and POST /api/arra/vault {action:'share'} (the oracle_vault door): file= never reads a data-dir file.
import { beforeAll, expect, test } from 'bun:test';
import path from 'node:path';
import { makeNode, SECRET, vaultText } from '@tests/unit/arra/_confine-kit.ts';

let n: Awaited<ReturnType<typeof makeNode>>;
let handle: (r: Request) => Promise<Response>;
beforeAll(async () => {
  n = await makeNode();
  n.state('mcp-http-token');
  ({ arraRoutes: { handle } } = await import('@/routes/arra/index.ts') as any);
});
const post = async (url: string, body: unknown) => { const res = await handle(new Request(`http://arra.local${url}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })); return { status: res.status, text: await res.text() }; };

test.each([['/api/arra/share', (f: string) => ({ file: f, vault: 'org' })], ['/api/arra/vault', (f: string) => ({ action: 'share', file: f, vault: 'org' })]] as const)('%s refuses the token file', async (url, body) => {
  const r = await post(url, body(path.join(n.data, 'mcp-http-token')));
  expect(r.status).toBe(400);
  expect(r.text).toContain('psi folder');
  expect(r.text).not.toContain(SECRET);
  expect(vaultText(n.vault)).not.toContain(SECRET);
});

test('a psi note is shared through the same door', async () => {
  const r = await post('/api/arra/vault', { action: 'share', file: n.note, vault: 'org' });
  expect(r.status).toBe(200);
});
