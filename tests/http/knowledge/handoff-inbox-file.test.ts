// POST /api/handoff: a handoff is a file under ψ/inbox/handoff. It is not a learning and has no `sourceFile` of its
// own to send, so the note rule of the learn routes is not in its way. The MCP tool's arguments, mapped to the same
// route by the proxy, are answered the same.
import { expect, test } from 'bun:test';
import { exists, read, routesOf, rowCount } from '@tests/_support/note-writers-kit.ts';

const { default: knowledgeRoutes } = await import('@/routes/knowledge/routes.gen.ts');
const { proxyRequestForTool } = await import('@/mcp/http-proxy.ts');
const call = routesOf(knowledgeRoutes);

test('a handoff over HTTP is written under ψ/inbox/handoff and answered 201', async () => {
  const res = await call('POST', '/api/handoff', { content: '# Handoff\n\nThe queue is drained.', slug: 'queue-drained' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  expect(res.body).toMatchObject({ success: true, message: 'Handoff written.' });
  expect(res.body.file).toMatch(/^ψ\/inbox\/handoff\/\d{4}-\d{2}-\d{2}_\d{2}-\d{2}_queue-drained\.md$/);
  expect(read(res.body.file)).toBe('# Handoff\n\nThe queue is drained.');
});

test('the oracle_handoff arguments, mapped by the MCP proxy, are written the same way', async () => {
  const mapped = proxyRequestForTool('oracle_handoff', { content: 'handoff from an agent', slug: 'agent-note' })!;
  expect(mapped).toMatchObject({ method: 'POST', path: '/api/handoff' });
  const res = await call(mapped.method, mapped.path, mapped.body, { 'x-arra-client': 'mcp' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  expect(res.body.file).toMatch(/^ψ\/inbox\/handoff\/.*_agent-note\.md$/);
  expect(exists(res.body.file)).toBe(true);
});

test('a handoff stores no note row: the file is the handoff', () => {
  expect(rowCount()).toBe(0);
});
