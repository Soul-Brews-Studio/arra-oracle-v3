import { Children, isValidElement } from 'react';
import { PageHeader, PageShell, Segmented, type PageWidth } from '@ui-oracle/shared-ui';

const DEFAULT_TYPES = [
  { key: 'all', label: 'All' },
  { key: 'principle', label: 'Principles' },
  { key: 'learning', label: 'Learnings' },
  { key: 'retro', label: 'Retros' }
];

interface FilterItem {
  key: string;
  label: string;
}

interface NavItem {
  path: string;
  label: string;
}

interface SidebarLayoutProps {
  children: React.ReactNode;
  activeType?: string;
  onTypeChange?: (type: string) => void;
  filters?: FilterItem[];
  filterTitle?: string;
  linkBase?: string;
  navItems?: NavItem[];
  navTitle?: string;
  /** Page width passed to PageShell. Default `reading` (900px). */
  width?: PageWidth;
}

export const TOOLS_NAV: NavItem[] = [
  { path: '/traces', label: 'Traces' },
  { path: '/memory?tier=superseded', label: 'Superseded' },
  { path: '/memory?tier=handoff', label: 'Handoff' },
];

export function SidebarLayout({
  children,
  activeType = 'all',
  onTypeChange,
  filters = DEFAULT_TYPES,
  linkBase = '/feed',
  width = 'reading',
}: SidebarLayoutProps) {
  // Title first, then the section pills, like every other page: a leading
  // <PageHeader> child is lifted above the pill row.
  const [first, ...rest] = Children.toArray(children);
  const header = isValidElement(first) && first.type === PageHeader ? first : null;

  return (
    <PageShell width={width}>
      {header}
      {filters.length > 0 && (
        <Segmented
          className="mb-6"
          label="Filter"
          value={activeType}
          onChange={onTypeChange}
          items={filters.map((t) => ({ key: t.key, label: t.label, ...(onTypeChange ? {} : { href: t.key === 'all' ? linkBase : `${linkBase}?type=${t.key}` }) }))}
        />
      )}

      <div className="min-w-0">
        {header ? rest : children}
      </div>
    </PageShell>
  );
}
