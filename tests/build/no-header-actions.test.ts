/**
 * Ratchet (#3374): an indexing, export, sweep or ingest action with no header covers the default space only.
 * In the action code (indexer routes, src/indexer, huginn, the vector index routes) SQL scopes with activeTenantId(),
 * never with currentTenantId() (undefined with no header = "every space"). The allowlist may only shrink, and an
 * entry that no longer matches a line fails, so it cannot rot.
 */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '../..');
const SCOPE_DIRS = ['src/routes/indexer', 'src/indexer', 'src/huginn'];
const SCOPE_VECTOR = /^(indexer-|index-).*\.ts$/;
const SCOPE_FILES = ['src/server/vector-operations.ts'];

/** file -> the exact trimmed lines that may call currentTenantId(), each with the reason. */
const ALLOWED_CURRENT: Array<{ file: string; line: string; why: string }> = [
  { file: 'src/routes/indexer/start.ts', line: 'const named = currentTenantId();', why: 'runWithTenant(named) and the store factories pick tenants/<id>/ from the request context; SQL uses activeTenantId()' },
  { file: 'src/routes/indexer/reindex.ts', line: 'const task = runWithTenant(currentTenantId(), run)', why: 'the run keeps the request context; the job key is activeTenantId()' },
  { file: 'src/routes/vector/index-start.ts', line: 'const shared = currentTenantId() === undefined;', why: 'a named space indexes into its own store (replace); only the shared base store upserts' },
  { file: 'src/server/vector-operations.ts', line: 'const tenantId = currentTenantId();', why: 'search: a named space checks hits against the db; no header filters foreign hits (otherTenantIds)' },
];
/** A conditional WHERE on a tenant id: allowed only in the read-only vault report, whose CLI passes --tenant explicitly. */
const ALLOWED_WHERE: Array<{ file: string; why: string }> = [
  { file: 'src/indexer/vault-scan.ts', why: 'read-only report: the route passes readTenantId(), the CLI an explicit --tenant, no flag = whole db by design' },
];
const MAX_ALLOWED = 4;

function files(): string[] {
  const out = [...SCOPE_FILES];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (entry.name.endsWith('.ts')) out.push(rel);
    }
  };
  SCOPE_DIRS.forEach(walk);
  for (const name of fs.readdirSync(path.join(ROOT, 'src/routes/vector'))) if (SCOPE_VECTOR.test(name)) out.push(`src/routes/vector/${name}`);
  return out;
}
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const code = (text: string) => text.split('\n').map((line, i) => ({ n: i + 1, text: line.trim() }))
  .filter(({ text }) => !text.startsWith('//') && !text.startsWith('*') && !text.startsWith('/*') && !text.startsWith('import '));

test('currentTenantId() appears only on the allowlisted lines', () => {
  const found: string[] = [];
  for (const file of files()) for (const { n, text } of code(read(file))) {
    if (!text.includes('currentTenantId()')) continue;
    if (!ALLOWED_CURRENT.some((entry) => entry.file === file && text.includes(entry.line))) found.push(`${file}:${n}  ${text}`);
  }
  expect(found).toEqual([]);
});

test('the allowlist only shrinks, and each entry still matches a line', () => {
  expect(ALLOWED_CURRENT.length).toBeLessThanOrEqual(MAX_ALLOWED);
  for (const entry of ALLOWED_CURRENT) expect(read(entry.file)).toContain(entry.line);
  for (const entry of ALLOWED_WHERE) expect(read(entry.file)).toContain("tenantId ? 'WHERE");
});

test("no `tenantId ? 'WHERE` (a tenant filter that vanishes with no header)", () => {
  const found = files().filter((file) => !ALLOWED_WHERE.some((entry) => entry.file === file) && read(file).includes("tenantId ? 'WHERE"));
  expect(found).toEqual([]);
});

test('a space named in a request body is used only in a file that validates its token', () => {
  const found = files().filter((file) => /\bbody\.space\b/.test(read(file)) && !read(file).includes('validateTenantToken'));
  expect(found).toEqual([]);
});
