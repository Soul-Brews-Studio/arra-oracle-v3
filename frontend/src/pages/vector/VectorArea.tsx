// The Vector area: one page shell, nested routes under /vector/*.
// Mount once in App.tsx as <Route path="vector/*" element={<VectorArea />} />.
// Two rows, like every other page (2026-12-05): the header's tab row is the Search section's pages
// (Search · Ask · Vector · Compare …), so you can leave Vector sideways; Vector's own views sit in a
// second row under it. Before, Vector's views replaced the section row and Vector was the only page without it.
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppLink, PageHeader, PageShell, PillRow, pillClass } from '@ui-oracle/shared-ui';
import { VectorOverview } from './VectorOverview';
import { VectorSearch } from './VectorSearch';
import { VectorDocuments } from './VectorDocuments';
import { VectorExport } from './VectorExport';
import { VectorSettings } from './VectorSettings';
import { VectorIndex } from './VectorIndex';
import { VectorFirstRun } from './VectorFirstRun';
import { activeVectorTab, VECTOR_TABS } from './lib/tabs';

export function VectorArea() {
  const { pathname } = useLocation();
  const active = activeVectorTab(pathname);
  const tab = VECTOR_TABS.find((t) => t.key === active) ?? VECTOR_TABS[0];
  return (
    <PageShell width="wide">
      <PageHeader title="Vector" subtitle={tab.subtitle} />
      <PillRow label="Vector views" className="-mt-4 mb-8">
        {VECTOR_TABS.map((t) => (
          <AppLink
            key={t.key}
            to={t.path}
            role="tab"
            aria-selected={t.key === active}
            aria-current={t.key === active ? 'page' : undefined}
            className={pillClass(t.key === active)}
          >
            {t.label}
          </AppLink>
        ))}
      </PillRow>
      <Routes>
        <Route index element={<VectorOverview />} />
        <Route path="search" element={<VectorSearch />} />
        <Route path="results" element={<ResultsRedirect />} />
        <Route path="documents" element={<VectorDocuments />} />
        <Route path="export" element={<VectorExport />} />
        <Route path="index" element={<VectorIndex />} />
        <Route path="settings" element={<VectorSettings />} />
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
