// POST and PUT /api/learn with a `sourceFile`, as a named space, on the temp repo root of _tenant-kit. `tree()` lists
// every path the kit made, so a test can say that a refused request wrote nothing.
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, postLearn, repoRoot, root } from './_tenant-kit.ts';

export { dbMod, postLearn, repoRoot, root };
const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const handler = createTenantFetch((request) => learnRoutes.handle(request));

const now = Date.UTC(2026, 11, 22);
export const SPACES = ['cedar', 'maple'];
for (const id of SPACES) dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'active', now, now);

export const as = (space: string) => ({ 'x-oracle-tenant': space });

export async function putLearn(id: string, body: unknown, space = 'maple') {
  const res = await handler(new Request(`http://local/api/learn/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json', ...as(space) }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() as any };
}

/** Every path under the kit's temp root except the database files, relative and sorted. Links are listed, not followed. */
export function tree(dir = root): string[] {
  const out: string[] = [];
  const walk = (current: string) => {
    for (const name of fs.readdirSync(current).sort()) {
      const full = path.join(current, name);
      if (current === root && name.startsWith('oracle.db')) continue;
      out.push(path.relative(dir, full));
      if (fs.lstatSync(full).isDirectory()) walk(full);
    }
  };
  walk(dir);
  return out;
}

export const rows = () => (dbMod.sqlite.prepare('SELECT COUNT(*) AS n FROM oracle_documents').get() as { n: number }).n;
export const fileOf = (id: string) => (dbMod.sqlite.prepare('SELECT source_file FROM oracle_documents WHERE id = ?').get(id) as { source_file: string }).source_file;
