// The Vector area: one page shell, nested routes under /vector/*.
// Mount once in App.tsx as <Route path="vector/*" element={<VectorArea />} />.
// Two rows, like every other page (2026-12-05): the header's tab row is the Search section's pages
// (Search · Ask · Vector · Compare …), so you can leave Vector sideways. Vector's own four views sit under it as a
// smaller underline row, not a second row of pills: two pill rows read as two equal menus (Paper redesign, same day).
// /vector/settings and /vector/export redirect to the Settings section pages that do the same job.
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppLink, PageHeader, PageShell } from '@ui-oracle/shared-ui';
import { VectorOverview } from './VectorOverview';
import { VectorSearch } from './VectorSearch';
import { VectorDocuments } from './VectorDocuments';
import { VectorIndex } from './VectorIndex';
import { VectorFirstRun } from './VectorFirstRun';
import { activeVectorTab, REDIRECTS, VECTOR_TABS, vectorSubtitle } from './lib/tabs';

export function VectorArea() {
  const { pathname } = useLocation();
  const active = activeVectorTab(pathname);
  return (
    <PageShell width="wide">
      <PageHeader title="Vector" subtitle={vectorSubtitle(pathname)} />
      <nav aria-label="Vector views" className="-mt-4 mb-8 border-b border-border">
        <div role="tablist" aria-label="Vector views" className="flex gap-6 overflow-x-auto overflow-y-hidden">
          {VECTOR_TABS.map((t) => {
            const on = t.key === active;
            return (
              <AppLink key={t.key} to={t.path} role="tab" aria-selected={on} aria-current={on ? 'page' : undefined}
                className={`shrink-0 border-b-2 pb-2.5 text-[13px] leading-4 transition-colors ${on
                  ? 'border-accent font-semibold text-text-primary'
                  : 'border-transparent text-text-secondary hover:text-text-primary'}`}>
                {t.label}
              </AppLink>
            );
          })}
        </div>
      </nav>
      <Routes>
        <Route index element={<VectorOverview />} />
        <Route path="search" element={<VectorSearch />} />
        <Route path="results" element={<ResultsRedirect />} />
        <Route path="documents" element={<VectorDocuments />} />
        <Route path="export" element={<Navigate to={REDIRECTS.export} replace />} />
        <Route path="index" element={<VectorIndex />} />
        <Route path="settings" element={<Navigate to={REDIRECTS.settings} replace />} />
        <Route path="first-run" element={<VectorFirstRun />} />
        <Route path="*" element={<VectorOverview />} />
      </Routes>
    </PageShell>
  );
}

/** The retired UI had a separate full-page results route; Search now owns ?q=. */
function ResultsRedirect() {
  const { search } = useLocation();
  return <Navigate to={`../search${search}`} relative="path" replace />;
}
