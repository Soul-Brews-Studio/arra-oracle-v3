// Tab registry for the Vector area. Paths are absolute in-app paths (AppLink adds the base).
// Four views since 2026-12-05 (Paper "Style guide" redesign): the Vector row used to carry seven, two of which
// repeated pages the Settings section already has. Settings moved to /storage, Export to /export, and First run
// is a button on the Overview's empty state. Their old URLs still work: see REDIRECTS and VectorArea.

export type VectorTabKey = 'overview' | 'search' | 'documents' | 'index';
export type VectorTab = { key: VectorTabKey; path: string; label: string; subtitle: string };

export const VECTOR_TABS: VectorTab[] = [
  { key: 'overview', path: '/vector', label: 'Overview', subtitle: 'Collection health and providers.' },
  // "Query", not "Search": the section row above already has a Search tab (the main search page).
  { key: 'search', path: '/vector/search', label: 'Query', subtitle: 'Preview semantic matches by collection.' },
  { key: 'documents', path: '/vector/documents', label: 'Documents', subtitle: 'Browse indexed content and metadata by collection.' },
  { key: 'index', path: '/vector/index', label: 'Index', subtitle: 'Track backfill jobs, cost, and reindex collections.' },
];

/** Old Vector sub-pages that now live in the Settings section. */
export const REDIRECTS: Record<string, string> = { settings: '/storage', export: '/export' };

const ALIASES: Record<string, VectorTabKey> = { results: 'search', 'first-run': 'overview' };

/** Which tab a pathname belongs to. Works with any base prefix (/studio/vector/...). */
export function activeVectorTab(pathname: string): VectorTabKey {
  const parts = pathname.replace(/\/+$/, '').split('/');
  const at = parts.lastIndexOf('vector');
  const segment = at >= 0 ? parts[at + 1] : undefined;
  if (!segment) return 'overview';
  if (ALIASES[segment]) return ALIASES[segment];
  return VECTOR_TABS.find((t) => t.key === segment)?.key ?? 'overview';
}

/** Subtitle for the page header; First run keeps its own. */
export function vectorSubtitle(pathname: string): string {
  if (/\/vector\/first-run\/?$/.test(pathname)) return 'Optional setup wizard: backend, cost, first index.';
  return VECTOR_TABS.find((t) => t.key === activeVectorTab(pathname))?.subtitle ?? VECTOR_TABS[0].subtitle;
}
