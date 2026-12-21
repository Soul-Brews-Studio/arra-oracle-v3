import { useEffect, useState } from 'react';
import { apiUrl } from '../../host';
import { ALL_SPACES, getSpace, getTenant, onSpaceChange, setSpace, setTenant } from '../../space';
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
        // a tenant's display name (e.g. "Acme Works") when it has one, else its id (Nat 2026-12-20: org spaces)
        const list: Array<{ id: string; name: string }> = (b?.tenants ?? []).map((t: { id: string; name?: string }) => ({ id: t.id, name: t.name?.trim() || t.id })).filter((t: { id: string }) => t.id !== 'default');
        const rows = await Promise.all(list.map(async ({ id, name }) => {
          const st = await fetch(apiUrl('/api/v1/stats'), { headers: { accept: 'application/json', 'X-Oracle-Tenant': id } }).then((r) => r.json()).catch(() => null);
          return { id: `tenant:${id}`, label: name, docs: Number(st?.total ?? st?.data?.total ?? 0), role: 'oracle' as const };
        }));
        setOracles(rows);
      }).catch(() => setOracles([]));
  }, []);
  const tenant = getTenant();
  const currentId = tenant === ALL_SPACES ? 'all' : tenant ? `tenant:${tenant}` : space;
  return { spaces, oracles, currentId };
}

/**
 * Switch space. Pages load their data once on mount: reload so every list and search re-runs in the new space.
 * Everything (`all`) sets the all-spaces marker (#3299): Search and the Feed then read every tenant, the same notes the
 * picker counts. It used to clear the tenant, so they read the default tenant's share only.
 */
export function pickSpace(id: string, current: SpaceOption | undefined): void {
  if (id === current?.id) return;
  if (id === 'all') { setTenant(ALL_SPACES); setSpace('all'); }
  else if (id.startsWith('tenant:')) { setTenant(id.slice(7)); setSpace('all'); } else { setTenant(''); setSpace(id); }
  window.location.reload();
}
