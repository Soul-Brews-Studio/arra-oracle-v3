// The other clients of POST /api/learn, each with the body its own code builds: the MCP proxy (oracle_learn), the
// worker MCP, the arra CLI and the maw plugin. None of them names a file, so each note lands on the default path under
// ψ/memory/learnings: the file is there with the lesson in it, and the row holds what the client sent.
import { afterAll, expect, test } from 'bun:test';
import { read, routesOf, row, textOf } from '@tests/_support/note-writers-kit.ts';
import { proxyRequestFromEntry, workerMcpToolEntries } from '../../../workers/mcp/src/tools.ts';

const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { proxyRequestForTool } = await import('@/mcp/http-proxy.ts');
const { learnToolDef } = await import('@/tools/learn.ts');
const call = routesOf(learnRoutes);
const NOTE = /^ψ\/memory\/learnings\/\d{4}-\d{2}-\d{2}_[^/]+\.md$/;

// The CLI and the maw plugin fetch a base URL: here that URL is the learn routes, in this process.
const realFetch = globalThis.fetch;
const seen: { url: string; body: any }[] = [];
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const request = new Request(input as string, init);
  seen.push({ url: request.url, body: await request.clone().json() });
  return learnRoutes.handle(request);
}) as typeof fetch;
process.env.ORACLE_API = 'http://arra.test';
afterAll(() => { globalThis.fetch = realFetch; });

test('oracle_learn has no sourceFile argument', () => {
  expect(Object.keys(learnToolDef.inputSchema.properties)).not.toContain('sourceFile');
});

test('the oracle_learn arguments, mapped by the MCP proxy, are stored', async () => {
  const mapped = proxyRequestForTool('oracle_learn', { pattern: 'A lesson from an agent.', source: 'audit', concepts: ['writers'], project: 'acme/widgets', tier: 'learning' })!;
  expect(mapped).toMatchObject({ method: 'POST', path: '/api/learn' });
  const res = await call(mapped.method, mapped.path, mapped.body, { 'x-arra-client': 'mcp' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.file).toMatch(NOTE);
  expect(row(res.body.id)).toMatchObject({ type: 'learning', source_file: res.body.file, project: 'acme/widgets', concepts: '["writers"]', tier: 'learning', created_by: 'oracle_learn', tenant_id: 'default' });
  expect(read(res.body.file)).toContain('A lesson from an agent.');
  expect(textOf(res.body.id)).toContain('A lesson from an agent.');
});

test('the worker MCP body, built by the worker\'s own code, is stored', async () => {
  const entry = workerMcpToolEntries.find((tool) => tool.name === 'oracle_learn')!;
  const request = proxyRequestFromEntry(entry, { pattern: 'A lesson from the worker.', source: 'worker', concepts: ['writers'], project: 'github.com/Acme/Widgets', cwd: '/work/acme/widgets' })!;
  expect(request).toMatchObject({ method: 'POST', path: '/api/learn' });
  expect(Object.keys(request.body as object).sort()).toEqual(['concepts', 'cwd', 'pattern', 'project', 'source']);
  const res = await call(request.method!, request.path, request.body);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.file).toMatch(NOTE);
  expect(row(res.body.id)).toMatchObject({ type: 'learning', source_file: res.body.file, project: 'github.com/acme/widgets', concepts: '["writers"]', created_by: 'oracle_learn', tenant_id: 'default' });
  expect(read(res.body.file)).toContain('A lesson from the worker.');
});

test('arra-cli learn is stored', async () => {
  const { default: cliLearn } = await import('../../../cli/src/plugins/learn/index.ts');
  const result = await cliLearn({ source: 'cli', args: ['A lesson from the CLI.', '--concepts', 'writers,cli', '--source', 'arra-cli'] });
  expect(result.ok, JSON.stringify(result)).toBe(true);
  const sent = seen.at(-1)!;
  expect(sent.url).toBe('http://arra.test/api/learn');
  expect(Object.keys(sent.body).sort()).toEqual(['concepts', 'pattern', 'source']);
  const id = result.output!.match(/Learned: (\S+)/)![1];
  const stored = row(id)!;
  expect(stored).toMatchObject({ type: 'learning', project: null, concepts: '["writers","cli"]', created_by: 'oracle_learn', tenant_id: 'default' });
  expect(stored.source_file).toMatch(NOTE);
  expect(read(stored.source_file)).toContain('A lesson from the CLI.');
  expect(textOf(id)).toContain('A lesson from the CLI.');
});

test('maw arra learn is stored', async () => {
  const { runArra } = await import('@tools/maw-plugin/index.ts');
  let stored: any;
  const result = await runArra(['learn', 'A lesson from maw.', '--project', 'demo', '--concepts', 'writers,maw'], async (path, init) => {
    const res = await call(init?.method ?? 'GET', path, JSON.parse(String(init?.body)));
    if (res.status !== 200) throw new Error(JSON.stringify(res.body));
    return (stored = res.body);
  });
  expect(result.ok, JSON.stringify(result)).toBe(true);
  expect(stored.file).toMatch(NOTE);
  expect(row(stored.id)).toMatchObject({ type: 'learning', source_file: stored.file, project: 'demo', concepts: '["writers","maw"]', created_by: 'oracle_learn', tenant_id: 'default' });
  expect(read(stored.file)).toContain('A lesson from maw.');
});
