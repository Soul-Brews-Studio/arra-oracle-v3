import { apiUrl } from '../../host';
import { defaultSpace, type SpaceInfo } from './space-options';

/** The counts one space answers with (GET /api/v1/stats), as the Studio reads them. */
export interface SpaceStats { total: number; by_type?: Record<string, number>; by_type_files?: Record<string, number> }

const JSON_HEADERS = { accept: 'application/json' };

/** Organisations hosted by this arra, other than the default one: id plus a display name (the id when it has none). */
export async function listTenants(): Promise<Array<{ id: string; name: string }>> {
  const b = await fetch(apiUrl('/api/v1/tenants'), { headers: JSON_HEADERS }).then((r) => (r.ok ? r.json() : null));
  return (b?.tenants ?? [])
    .map((t: { id: string; name?: string }) => ({ id: t.id, name: t.name?.trim() || t.id }))
    .filter((t: { id: string }) => t.id !== 'default');
}

/** This arra's own spaces (always the default tenant: the tenant fetch wrapper skips this path). Null when unreadable. */
export async function listOwnSpaces(): Promise<SpaceInfo[] | null> {
  const b = await fetch(apiUrl('/api/v1/arra/spaces'), { headers: JSON_HEADERS }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return b?.spaces ?? null;
}

/** The own spaces for the picker: the server's list, or its default space where it does not give the list to this page. */
export async function pickerSpaces(): Promise<{ spaces: SpaceInfo[]; listed: boolean }> {
  const own = await listOwnSpaces();
  return own ? { spaces: own, listed: true } : { spaces: [defaultSpace((await fetchTenantStats('default'))?.total ?? NaN)], listed: false };
}

/** One tenant's stats, read with an explicit X-Oracle-Tenant header (a header the wrapper leaves alone). Null on any failure. */
export async function fetchTenantStats(id: string): Promise<SpaceStats | null> {
  const st = await fetch(apiUrl('/api/v1/stats'), { headers: { ...JSON_HEADERS, 'X-Oracle-Tenant': id } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!st) return null;
  const body = st.data ?? st;
  return { total: Number(body.total ?? 0), by_type: body.by_type, by_type_files: body.by_type_files };
}
