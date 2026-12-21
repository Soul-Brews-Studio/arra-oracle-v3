import { useEffect, useState } from 'react';
import { apiUrl } from '../../host';
import { getSpace, getTenant, onSpaceChange, setSpace, setTenant } from '../../space';
import type { SpaceInfo, SpaceOption } from './space-options';

/**
 * The Space picker's one data source: this arra's own spaces (/api/v1/arra/spaces, always the default tenant: the
 * tenant fetch wrapper skips that path) and each organisation hosted here with its note count, plus the chosen id.
 */
export function useSpaces() {
  const [spaces, setSpaces] = useState<SpaceInfo[] | null>(null);
  const [oracles, setOracles] = useState<SpaceInfo[]>([]);
  const [space, setLocal] = useState(getSpace);
  useEffect(() => onSpaceChange(setLocal), []);
  useEffect(() => {
    fetch(apiUrl('/api/v1/arra/spaces'), { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null)).then((b) => setSpaces(b?.spaces ?? null)).catch(() => setSpaces(null));
    // Tenants = other oracles hosted by this arra; count each one's documents as that tenant.
    fetch(apiUrl('/api/v1/tenants'), { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (b) => {
        // a tenant's display name (e.g. "Nonsense Matters") when it has one, else its id (Nat 2026-12-20: org spaces)
        const list: Array<{ id: string; name: string }> = (b?.tenants ?? []).map((t: { id: string; name?: string }) => ({ id: t.id, name: t.name?.trim() || t.id })).filter((t: { id: string }) => t.id !== 'default');
        const rows = await Promise.all(list.map(async ({ id, name }) => {
          const st = await fetch(apiUrl('/api/v1/stats'), { headers: { accept: 'application/json', 'X-Oracle-Tenant': id } }).then((r) => r.json()).catch(() => null);
          return { id: `tenant:${id}`, label: name, docs: Number(st?.total ?? st?.data?.total ?? 0), role: 'oracle' as const };
        }));
        setOracles(rows);
      }).catch(() => setOracles([]));
  }, []);
  const tenant = getTenant();
  const currentId = tenant ? `tenant:${tenant}` : space;
  return { spaces, oracles, currentId };
}

/** Switch space. Pages load their data once on mount: reload so every list and search re-runs in the new space. */
export function pickSpace(id: string, current: SpaceOption | undefined): void {
  if (id === current?.id) return;
  if (id.startsWith('tenant:')) { setTenant(id.slice(7)); setSpace('all'); } else { setTenant(''); setSpace(id); }
  window.location.reload();
}
