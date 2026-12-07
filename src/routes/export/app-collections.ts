/**
 * GET /api/export/app/collections: every table the app export can dump, with its row count. The counts run on the
 * count worker (src/db/cached-inventory.ts tableRowCounts) and are kept 5 minutes; while a cold count is still running
 * (about 30 s on a 530k-document index) the answer says `counting: true` and rowCount is null, instead of holding the
 * server thread. It used to load every row of every table to count them: 217 s, and every other request waited.
 * A connection passed in (tests) is counted in-process with COUNT(*).
 */
import { getTableColumns } from 'drizzle-orm';
import { tableRowCounts } from '../../db/cached-inventory.ts';
import { currentTenantId } from '../../middleware/tenant.ts';
import { route } from '../route.ts';
import { APP_EXPORT_FORMATS, countRows, tableMap, type ExportAppDeps } from './app.ts';

type Table = ReturnType<typeof tableMap> extends Map<string, infer T> ? T : never;
const quote = (value: string, mark: string) => `${mark}${value.replaceAll(mark, mark + mark)}${mark}`;

/** SELECT count(*) AS n FROM "<table>", limited to the current tenant when the table has a tenant column. */
export function countQuery(name: string, table: Table, tenantId = currentTenantId()): string {
  const column = (getTableColumns(table as never) as Record<string, { name: string }>).tenantId?.name;
  const where = tenantId && column ? ` WHERE ${quote(column, '"')} = ${quote(tenantId, "'")}` : '';
  return `SELECT count(*) AS n FROM ${quote(name, '"')}${where}`;
}

async function countsWithin(tables: Array<[string, Table]>, ms: number): Promise<Record<string, number> | undefined> {
  const counting = tableRowCounts(tables.map(([name, table]) => [name, countQuery(name, table)]));
  return Promise.race([counting.catch(() => undefined), Bun.sleep(ms).then(() => undefined)]);
}

export default route('GET /api/export/app/collections', (app, path, deps: ExportAppDeps = {}) => app.get(path, async () => {
  const tables = [...tableMap()];
  const counts = deps.connection
    ? Object.fromEntries(tables.map(([name, table]) => [name, countRows(deps.connection!, table)]))
    : await countsWithin(tables, 2_000);
  const collections = tables.map(([name]) => ({ name, rowCount: counts ? counts[name] ?? 0 : null }));
  return { collections, ...(counts ? {} : { counting: true }), formats: APP_EXPORT_FORMATS, graph: { collection: 'relationships' } };
}));
