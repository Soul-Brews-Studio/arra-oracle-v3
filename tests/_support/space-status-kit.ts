// A space whose tenants row an earlier build stored under more than one case of its id (#3388): the vault ingest kit's
// temp database and vault, the tenant routes as a store admin, and helpers to plant rows and to ask.
import { ingestKit } from '@tests/http/indexer/vaults-ingest-kit.ts';

const MASTER = 'space-status-test-admin';
export const kit = await ingestKit();
const { createTenantsApi } = await import('@/routes/tenants/index.ts');
const api = createTenantsApi({ ORACLE_MCP_HTTP_TOKEN: MASTER });

/** The tenants row the way an earlier build stored it: the id in the case the request carried. */
export function plant(id: string, status: 'active' | 'disabled'): void {
  kit.dbMod.sqlite.prepare('INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, 1, 1)').run(id, id, status);
  kit.dbMod.forgetSpaceSpellingsForTests();
}

export const statusOf = (id: string) => (kit.dbMod.sqlite.prepare('SELECT status FROM tenants WHERE id = ?').get(id) as { status: string } | null)?.status;
export const rowCount = () => (kit.dbMod.sqlite.prepare('SELECT COUNT(*) AS n FROM tenants').get() as { n: number }).n;

export async function upsert(body: { id: string; status?: 'active' | 'disabled' }) {
  const res = await api.handle(new Request('http://local/api/tenants', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${MASTER}` }, body: JSON.stringify(body),
  }));
  return { status: res.status, body: await res.json() as any };
}

export async function get(id: string) {
  const res = await api.handle(new Request(`http://local/api/tenants/${id}`));
  return { status: res.status, body: await res.json() as any };
}

export async function list(): Promise<Array<{ id: string; status: string }>> {
  return (await (await api.handle(new Request('http://local/api/tenants'))).json() as any).tenants;
}

/** The answer of an ingest into `space`: 200 starts a job (waited for, so the next one is not a 409), 400 refuses the space. */
export async function ingest(space: string): Promise<number> {
  const res = await kit.post({ projects: ['github.com/acme/two-oracle'], space });
  if (res.status === 200) await kit.finished(((await res.json()) as { job: { id: string } }).job.id);
  return res.status;
}
