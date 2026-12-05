// The Vector area: one page shell, one tab row, nested routes under /vector/*.
// Mount once in App.tsx as <Route path="vector/*" element={<VectorArea />} />.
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
  const tabs = (
    <PillRow label="Vector sections">
      {VECTOR_TABS.map((t) => (
        <AppLink key={t.key} to={t.path} role="tab" aria-selected={t.key === active} className={pillClass(t.key === active)}>
          {t.label}
        </AppLink>
      ))}
    </PillRow>
  );
  return (
    <PageShell width="wide">
      <PageHeader title="Vector" subtitle={tab.subtitle} tabs={tabs} />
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
