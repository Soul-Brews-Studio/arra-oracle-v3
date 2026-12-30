// oracle_learn, embedded and through the HTTP proxy mapping (POST /api/learn): one table of `project` forms. Every form
// the embedded tool takes is taken through the proxy. Each path stores what it always stored: the embedded tool the
// `github.com/owner/repo` it reads from the value (none from a plain name, or from a value with spaces around it: it
// derives one, here none), the HTTP route the value as sent, lowercased, without the spaces around it. A value that may
// not be a project is an error on both and stores nothing.
import { expect, test, afterAll } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { learn, projectOf, repo, rowCount } from '@tests/unit/tools/_learn-vault-kit.ts';

fs.mkdirSync(path.join(repo, 'ψ', 'memory', 'learnings'), { recursive: true });
const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const { proxyToolCall } = await import('@/mcp/http-proxy.ts');
const handler = createTenantFetch((request) => learnRoutes.handle(request));
const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (request) => handler(request) });
afterAll(() => { server.stop(true); });

let n = 0;
async function proxied(project: string) {
  const res = await proxyToolCall(`http://127.0.0.1:${server.port}`, 'oracle_learn', { pattern: `a proxied note ${++n}`, project });
  const text = res.content[0].text;
  let out: { id?: string } = {};
  try { out = JSON.parse(text); } catch { /* an error text */ }
  return { isError: res.isError === true, id: out.id, text };
}

const FORMS: Array<[string, string | null, string]> = [
  ['github.com/Owner/Repo', 'github.com/owner/repo', 'github.com/owner/repo'], ['Owner/Repo', 'github.com/owner/repo', 'owner/repo'],
  ['https://github.com/Owner/Repo', 'github.com/owner/repo', 'https://github.com/owner/repo'], ['https://github.com/Owner/Repo/', 'github.com/owner/repo', 'https://github.com/owner/repo/'],
  ['https://github.com/Owner/Repo.git', 'github.com/owner/repo', 'https://github.com/owner/repo.git'], ['http://github.com/Owner/Repo/tree/main', 'github.com/owner/repo', 'http://github.com/owner/repo/tree/main'],
  ['/Users/n/Code/github.com/O/R', 'github.com/o/r', '/users/n/code/github.com/o/r'], ['/Users/n/Code/github.com/O/R/', 'github.com/o/r', '/users/n/code/github.com/o/r/'],
  ['/home/n/ghq/github.com/O/R', 'github.com/o/r', '/home/n/ghq/github.com/o/r'], ['/Users/n/Code/github.com/O/R/src/x', 'github.com/o/r', '/users/n/code/github.com/o/r/src/x'],
  ['owner/.github', 'github.com/owner/.github', 'owner/.github'], ['github.com/Owner', 'github.com/github.com/owner', 'github.com/owner'],
  ['  owner/repo  ', null, 'owner/repo'], ['my-project', null, 'my-project'], ['gitlab.com/X/Y', null, 'gitlab.com/x/y'], ['/some/local/path/', null, '/some/local/path/'], ['Arra Oracle', null, 'arra oracle'],
];
const NOT_NAMES = ['../..', 'github.com/../..', 'a\\b', 'owner/repo\n', '/tmp/../x', 'https://github.com/../up/', '../../github.com/o/r'];

test.each(FORMS)('project %p is taken on both: embedded stores %p, the proxy stores %p', async (project, embeddedStored, httpStored) => {
  const embedded = await learn({ project });
  expect(embedded.isError, JSON.stringify(embedded.out)).toBe(false);
  const viaProxy = await proxied(project);
  expect(viaProxy.isError, viaProxy.text).toBe(false);
  expect(projectOf(embedded.out.id!)).toBe(embeddedStored);
  expect(projectOf(viaProxy.id!)).toBe(httpStored);
});

test.each(NOT_NAMES)('a value that may not be a project (case %#) is an error on both and stores nothing', async (project) => {
  const rows = rowCount();
  expect((await learn({ project })).isError).toBe(true);
  const viaProxy = await proxied(project);
  expect(viaProxy.isError).toBe(true);
  expect(viaProxy.text).toContain('Invalid project');
  expect(rowCount()).toBe(rows);
});
