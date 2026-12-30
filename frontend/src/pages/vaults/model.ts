import type { Vault, VaultScan } from '../../api/vaults';

export type Chip = 'all' | 'mostly' | 'clean' | 'notIndexed';
export type SortKey = 'project' | 'files' | 'indexed' | 'share' | 'areas';
export interface Sort { key: SortKey; dir: 'asc' | 'desc' }
export const DEFAULT_SORT: Sort = { key: 'indexed', dir: 'desc' };
export const PAGE_SIZE = 100;

/** The share of a vault's indexed documents that came from clones, 0..1. */
export const share = (v: Vault): number => (v.indexed > 0 ? v.noiseIndexed / v.indexed : 0);
export const orgOf = (project: string): string => project.split('/')[1] ?? project;
export const repoOf = (project: string): string => project.split('/').slice(2).join('/') || project;

const matches: Record<Chip, (v: Vault) => boolean> = {
  all: () => true,
  mostly: (v) => share(v) > 0.5,
  clean: (v) => v.noiseIndexed === 0 && v.indexed > 0,
  notIndexed: (v) => v.indexed === 0 && v.files > 0,
};

export function chipCounts(vaults: readonly Vault[]): Record<Chip, number> {
  const out: Record<Chip, number> = { all: 0, mostly: 0, clean: 0, notIndexed: 0 };
  for (const v of vaults) for (const k of Object.keys(out) as Chip[]) if (matches[k](v)) out[k]++;
  return out;
}

export const filterVaults = (vaults: readonly Vault[], chip: Chip): Vault[] => vaults.filter(matches[chip]);

const keyOf = (v: Vault, key: SortKey): number | string => {
  if (key === 'project') return v.project;
  if (key === 'files') return v.files;
  if (key === 'indexed') return v.indexed;
  if (key === 'share') return share(v);
  return v.areas.length;
};

export function sortVaults(vaults: readonly Vault[], sort: Sort): Vault[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...vaults].sort((a, b) => {
    const x = keyOf(a, sort.key), y = keyOf(b, sort.key);
    const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
    return c * sign || a.project.localeCompare(b.project);
  });
}

/** A click on a header: the same column flips direction, a new one starts descending (the project name ascending). */
export const nextSort = (sort: Sort, key: SortKey): Sort =>
  sort.key === key ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'project' ? 'asc' : 'desc' };

export function summaryOf(scan: VaultScan) {
  const t = scan.totals;
  return { files: t.files, vaults: t.vaults, indexed: t.indexed, noisePct: t.indexed ? Math.round((t.noiseIndexed / t.indexed) * 100) : 0, noise: t.noiseIndexed, links: t.links };
}

/** What the action bar says about the picked rows. */
export function pickedTotals(vaults: readonly Vault[], picked: ReadonlySet<string>) {
  let count = 0, files = 0;
  for (const v of vaults) if (picked.has(v.project)) { count++; files += v.files; }
  return { count, files };
}

/** "learn 23 · lab 18 · writing 18": the top three areas, the area's last path segment. */
export const holds = (v: Vault): string => v.areas.slice(0, 3).map((a) => `${a.area.split('/').pop()} ${a.files}`).join(' · ');
