// oracle_learn, embedded and through the HTTP proxy mapping (POST /api/learn): one table of `project` forms. Every form
// the embedded tool takes is taken through the proxy, and a form that names a repo is stored as the same value on both.
// A plain name that names no repo is taken on both: the embedded tool names no project from it (it derives one, here
// none), the HTTP route stores the name. A value that is not a project name is an error on both and stores nothing.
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

const REPO: Array<[string, string]> = [
  ['github.com/Owner/Repo', 'github.com/owner/repo'], ['Owner/Repo', 'github.com/owner/repo'], ['https://github.com/Owner/Repo', 'github.com/owner/repo'],
  ['https://github.com/Owner/Repo/', 'github.com/owner/repo'], ['https://github.com/Owner/Repo.git', 'github.com/owner/repo'], ['http://github.com/Owner/Repo/tree/main', 'github.com/owner/repo'],
  ['/Users/n/Code/github.com/O/R', 'github.com/o/r'], ['/Users/n/Code/github.com/O/R/', 'github.com/o/r'], ['/home/n/ghq/github.com/O/R', 'github.com/o/r'],
  ['/Users/n/Code/github.com/O/R/src/x', 'github.com/o/r'], ['  owner/repo  ', 'github.com/owner/repo'], ['owner/.github', 'github.com/owner/.github'],
];
const PLAIN: Array<[string, string]> = [['my-project', 'my-project'], ['gitlab.com/X/Y', 'gitlab.com/x/y'], ['/some/local/path/', 'some/local/path'], ['Arra Oracle', 'arra oracle']];
const NOT_NAMES = ['../..', 'github.com/../..', 'a\\b', 'owner/repo\n', '/tmp/../x', 'https://github.com/../up/'];

test.each(REPO)('project %p: embedded and proxied both store %p', async (project, stored) => {
  const embedded = await learn({ project });
  expect(embedded.isError, JSON.stringify(embedded.out)).toBe(false);
  const viaProxy = await proxied(project);
  expect(viaProxy.isError, viaProxy.text).toBe(false);
  expect(projectOf(embedded.out.id!)).toBe(stored);
  expect(projectOf(viaProxy.id!)).toBe(projectOf(embedded.out.id!));
});

test.each(PLAIN)('plain name %p is taken on both: no project named embedded, %p stored through the proxy', async (project, stored) => {
  const embedded = await learn({ project });
  expect(embedded.isError, JSON.stringify(embedded.out)).toBe(false);
  expect(projectOf(embedded.out.id!)).toBeNull();
  const viaProxy = await proxied(project);
  expect(viaProxy.isError, viaProxy.text).toBe(false);
  expect(projectOf(viaProxy.id!)).toBe(stored);
});

test.each(NOT_NAMES)('a value that is not a project name (case %#) is an error on both and stores nothing', async (project) => {
  const rows = rowCount();
  expect((await learn({ project })).isError).toBe(true);
  const viaProxy = await proxied(project);
  expect(viaProxy.isError).toBe(true);
  expect(viaProxy.text).toContain('Invalid project');
  expect(rowCount()).toBe(rows);
});
