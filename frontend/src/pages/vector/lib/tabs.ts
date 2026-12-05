// Tab registry for the Vector area. Paths are absolute in-app paths (AppLink adds the base).

export type VectorTabKey = 'overview' | 'search' | 'documents' | 'index' | 'export' | 'settings' | 'first-run';
export type VectorTab = { key: VectorTabKey; path: string; label: string; subtitle: string };

export const VECTOR_TABS: VectorTab[] = [
  { key: 'overview', path: '/vector', label: 'Overview', subtitle: 'Collection health, providers, storage and quick export.' },
  { key: 'search', path: '/vector/search', label: 'Search', subtitle: 'Preview semantic matches by collection.' },
  { key: 'documents', path: '/vector/documents', label: 'Documents', subtitle: 'Browse indexed content and metadata by collection.' },
  { key: 'index', path: '/vector/index', label: 'Index', subtitle: 'Track backfill jobs, cost, and reindex collections.' },
  { key: 'export', path: '/vector/export', label: 'Export', subtitle: 'Download vector collections in any available format.' },
  { key: 'settings', path: '/vector/settings', label: 'Settings', subtitle: 'Adapters, models, providers and storage services.' },
  { key: 'first-run', path: '/vector/first-run', label: 'First run', subtitle: 'Optional setup wizard: backend, cost, first index.' },
];

const ALIASES: Record<string, VectorTabKey> = { results: 'search' };

/** Which tab a pathname belongs to. Works with any base prefix (/studio/vector/...). */
export function activeVectorTab(pathname: string): VectorTabKey {
  const parts = pathname.replace(/\/+$/, '').split('/');
  const at = parts.lastIndexOf('vector');
  const segment = at >= 0 ? parts[at + 1] : undefined;
  if (!segment) return 'overview';
  if (ALIASES[segment]) return ALIASES[segment];
  return VECTOR_TABS.find((t) => t.key === segment)?.key ?? 'overview';
}
