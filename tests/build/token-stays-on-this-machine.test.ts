/**
 * A token of a server goes to that server: not to the proxy of the shell, not where a redirect points. `tokenFetch` (src/arra/loopback-base.ts) sees to
 * both, so whoever calls `fetch` itself stands in a list with the reason (fetch-callers.ts), and a new file fails until somebody has thought about it.
 * The maw plugins are installed as a folder of their own and carry a copy of that file.
 */
import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { Glob } from 'bun';
import { ENTRIES, LOADS_PLUGINS, NO_TOKEN, OWN_RULE, PASSES_ON } from './fetch-callers.ts';

const HELPER = 'src/arra/loopback-base.ts';
const COPIES = ['tools/maw-plugin/loopback-base.ts', 'tools/maw-plugin-arra/commands/loopback-base.ts'];
/** `fetch(...)` called, or the global one handed on (`?? fetch;`, `= fetch,`), and node's http. Not `fetch(request) {` and `fetch: (...)`, which declare one. */
const FETCH = /(?<![\w$.'"`-])(?<!async )(?:(?:globalThis|Bun)\.)?fetch\((?!\w*\??:|\)|\{)|(?:\?\?|[=,(|]|=>)\s*(?:(?:globalThis|Bun)\.)?fetch\s*(?:[,;)}]|$)|\bhttps?\.(?:request|get)\(/;
/** Names a credential in any way, or passes on every header it got. */
const TOKEN = /bearer|authorization|x-api-key|x-oracle-tenant-token|ARRA_API_TOKEN|ARRA_API_KEY|ORACLE_MCP_HTTP_TOKEN|new Headers\((?:request|req)\.headers\)/i;
const LOADS = /\b(?:loadUnifiedPlugins|discoverUnifiedPluginManifests|watchPluginManifests)\(/;
const code = (path: string) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((line) => line.replace(/(^|\s)\/\/.*$/, ''));

const files = ['src', 'cli/src', 'tools', 'scripts', 'bin', 'workers', 'api', 'packages', 'deploy', 'services'].filter(existsSync).flatMap((root) => [...new Glob('**/*.{ts,tsx,js,mjs}').scanSync(root)].map((path) => `${root}/${path}`))
  .filter((path) => !/node_modules|\.test\.ts$|__tests__|\/dist\//.test(path) && path !== HELPER && !COPIES.includes(path)).sort();
const callers = files.filter((path) => code(path).some((line) => FETCH.test(line)));

test('the pattern sees every way to call it', () => {
  for (const line of ['await fetch(url, {', 'return fetch(url)', 'globalThis.fetch(url)', 'Bun.fetch(url)', 'const f = deps.fetch ?? fetch;', 'fetcher: typeof fetch = fetch) {', 'http.request(url)', 'retry(() => fetch(target, {']) expect([line, FETCH.test(line)]).toEqual([line, true]);
  for (const line of ['async fetch(req) {', 'fetch(request: Request): Response {', 'app.fetch(request)', 'fetcher?: typeof fetch;', 'prefetch(url)']) expect([line, FETCH.test(line)]).toEqual([line, false]);
  for (const line of ["'Bearer ' + token", '`bearer ${t}`', "['Bearer', token].join(' ')", 'env.ARRA_API_KEY', "'x-oracle-tenant-token'", 'new Headers(request.headers)']) expect([line, TOKEN.test(line)]).toEqual([line, true]);
});

test('who calls fetch itself stands in the list, with the reason', () => {
  expect(callers).toEqual([...Object.keys(NO_TOKEN), ...Object.keys(OWN_RULE), ...Object.keys(PASSES_ON)].sort());
});

test('who is said to send no token names none', () => {
  expect(Object.keys(NO_TOKEN).filter((path) => code(path).some((line) => TOKEN.test(line)))).toEqual([]);
});

test('"is it this machine?" has one answer', () => {
  expect(files.filter((path) => TOKEN.test(code(path).join('\n')) && code(path).some((line) => /localhost\|127|'127\.0\.0\.1',\s*'localhost'/.test(line)))).toEqual([]);
});

test('the maw plugins carry the same file', () => {
  for (const copy of COPIES) expect([copy, existsSync(copy) && readFileSync(copy, 'utf8') === readFileSync(HELPER, 'utf8')]).toEqual([copy, true]);
  expect(JSON.parse(readFileSync('tools/maw-plugin/package.json', 'utf8')).files).toContain('loopback-base.ts'); // else a packed plugin lacks it
});

test('every process that runs plugins asks this machine directly, before it loads one', () => {
  for (const [entry, first] of Object.entries(ENTRIES)) expect([entry, first.test(code(entry).join('\n'))]).toEqual([entry, true]);
  const loaders = files.filter((path) => code(path).some((line) => LOADS.test(line) && !/export (async )?function/.test(line)));
  expect(loaders).toEqual(Object.keys(LOADS_PLUGINS).sort());
  for (const [path, entries] of Object.entries(LOADS_PLUGINS)) for (const entry of entries) expect([path, entry, entry in ENTRIES]).toEqual([path, entry, true]);
});
