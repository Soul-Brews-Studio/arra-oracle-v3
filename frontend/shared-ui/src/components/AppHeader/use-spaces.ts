import { useEffect, useState, useSyncExternalStore } from 'react';
import { ALL_SPACES, getSpace, getTenant, onSpaceChange, setSpace, setTenant } from '../../space';
import { fetchTenantStats, listTenants, pickerSpaces } from './tenant-stats';
import { currentSpaceId, type SpaceInfo } from './space-options';

/** What the fetch wrapper and spaceParam read for the next request, read again when it changes, in another tab too. */
const carriedId = () => currentSpaceId(getTenant(), getSpace());
/** What this page loaded its lists with. Another tab can change the choice afterwards: the chip follows, the lists do not. */
const loadedWith = { tenant: getTenant(), space: getSpace() };

/**
 * The Space picker's one data source: this arra's own spaces (/api/v1/arra/spaces, always the default tenant: the
 * tenant fetch wrapper skips that path; `listed` is false where the server refuses the list and only its default space stands here) and each organisation hosted here with its note count, plus the chosen id.
 */
export function useSpaces() {
  const [spaces, setSpaces] = useState<SpaceInfo[] | null>(null);
  const [listed, setListed] = useState(true);
  const [oracles, setOracles] = useState<SpaceInfo[]>([]);
  const currentId = useSyncExternalStore(onSpaceChange, carriedId, carriedId);
  useEffect(() => {
    pickerSpaces().then((own) => { setSpaces(own.spaces); setListed(own.listed); }).catch(() => setSpaces(null));
    // Tenants = other oracles hosted by this arra; count each one's documents as that tenant.
    // a tenant's display name (e.g. "Acme Works") when it has one, else its id (Nat 2026-12-20: org spaces)
    listTenants()
      .then(async (list) => {
        const rows = await Promise.all(list.map(async ({ id, name }) => {
          const st = await fetchTenantStats(id);
          return { id: `tenant:${id}`, label: name, docs: Number(st?.total ?? 0), role: 'oracle' as const };
        }));
        setOracles(rows);
      }).catch(() => setOracles([]));
  }, []);
  return { spaces, oracles, listed, currentId };
}

/**
 * Switch space. Pages load their data once on mount: reload so every list and search re-runs in the new space.
 * Everything (`all`) sets the all-spaces marker (#3299): Search and the Feed then read every tenant, the same notes the
 * picker counts. Nothing happens only when the page loaded with exactly this and the requests still carry it.
 */
export function pickSpace(id: string): void {
  const tenant = id === 'all' ? ALL_SPACES : id.startsWith('tenant:') ? id.slice(7) : '';
  const space = id === 'all' || id.startsWith('tenant:') ? 'all' : id;
  const is = (now: { tenant: string; space: string }) => now.tenant === tenant && now.space === space;
  if (is(loadedWith) && is({ tenant: getTenant(), space: getSpace() })) return;
  setTenant(tenant);
  setSpace(space);
  window.location.reload();
}
