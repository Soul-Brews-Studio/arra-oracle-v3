// POST /api/research/note: a research note is stored as a learning. The route chooses no file of its own, so the note
// lands on the default path, ψ/memory/learnings/<date>_<slug>.md. The MCP tool's arguments, mapped by the proxy to the
// same route, are stored the same way.
import { expect, test } from 'bun:test';
import { read, routesOf, row, textOf } from '@tests/_support/note-writers-kit.ts';

const { default: researchRoutes } = await import('@/routes/research/routes.gen.ts');
const { proxyRequestForTool } = await import('@/mcp/http-proxy.ts');
const call = routesOf(researchRoutes);
const NOTE = /^ψ\/memory\/learnings\/\d{4}-\d{2}-\d{2}_[^/]+\.md$/;

test('a research note over HTTP is a learning row with its file under ψ/memory/learnings', async () => {
  const res = await call('POST', '/api/research/note', {
    title: 'Writers audit note', question: 'Which writers store a note?', recommendation: 'Keep one rule per route.',
    repo: 'github.com/acme/widgets', repoEvidence: [{ path: 'src/routes/research/note.ts', summary: 'builds a learning' }], concepts: ['audit'],
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.success).toBe(true);
  expect(res.body.file).toMatch(NOTE);
  expect(row(res.body.id)).toMatchObject({ type: 'learning', source_file: res.body.file, project: 'github.com/acme/widgets', created_by: 'oracle_learn' });
  expect(read(res.body.file)).toContain('Keep one rule per route.');
  expect(textOf(res.body.id)).toContain('Writers audit note');
});

test('the oracle_research_note arguments, mapped by the MCP proxy, are stored the same way', async () => {
  const mapped = proxyRequestForTool('oracle_research_note', { title: 'Agent research note', recommendation: 'Ship the audit.', project: 'acme/widgets' })!;
  expect(mapped).toMatchObject({ method: 'POST', path: '/api/research/note' });
  const res = await call(mapped.method, mapped.path, mapped.body, { 'x-arra-client': 'mcp' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.file).toMatch(NOTE);
  expect(row(res.body.id)).toMatchObject({ type: 'learning', project: 'acme/widgets' });
});
