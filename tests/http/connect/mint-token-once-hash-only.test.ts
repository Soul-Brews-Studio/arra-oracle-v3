// POST /api/connect/token returns the token once; the database keeps only its sha256 (never the token, in no column).
import { createHash } from 'node:crypto';
import { beforeEach, expect, test } from 'bun:test';
import { db, memberTokens, sqlite } from '@/db/index.ts';
import { asLogin, call, connect, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('the answer has the token, /mcp and read scope; the row has the hash and nothing secret', async () => {
  const { status, body } = await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('ann@acme.test', 'Ann Lee'), body: {} });
  expect(status).toBe(200);
  expect(body.token).toMatch(/^arra_m_[A-Za-z0-9_-]{43}$/);
  expect(body).toMatchObject({ mcpPath: '/mcp', scope: 'read', login: 'ann@acme.test', tenant: 'default' });
  const rows = db.select().from(memberTokens).all();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ login: 'ann@acme.test', displayName: 'Ann Lee', tenantId: 'default', scope: 'read', revokedAt: null, lastUsedAt: null });
  expect(rows[0].tokenHash).toBe(createHash('sha256').update(body.token).digest('hex'));
  expect(JSON.stringify(rows)).not.toContain(body.token);
  const dump = sqlite.query('SELECT * FROM member_tokens').all();
  expect(JSON.stringify(dump)).not.toContain(body.token.slice(7));
});

test('GET /me never repeats the token', async () => {
  const minted = await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('ann@acme.test'), body: {} });
  const me = await call(connect(), 'GET', '/api/connect/me', { headers: asLogin('ann@acme.test') });
  expect(me.body.tokens).toHaveLength(1);
  expect(Object.keys(me.body.tokens[0]).sort()).toEqual(['created_at', 'id', 'last_used_at', 'revoked', 'scope']);
  expect(JSON.stringify(me.body)).not.toContain(minted.body.token);
});
