import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { BasePathProvider, useBase, withBase, BuildFooter, isManuallyDisconnected, PageSkeleton, useStudioMode } from '@ui-oracle/shared-ui';
import { StudioShell } from './components/StudioShell';

import { Overview } from './pages/Overview';
import { Home } from './pages/Home';
import { DocDetail } from './pages/DocDetail';
import { Search } from './pages/Search';
import { Feed } from './pages/feed/Feed';
import { Connect } from './pages/connect/Connect';
import { Activity } from './pages/Activity';
import { Traces } from './pages/Traces';
import { Login } from './pages/Login';
import { Settings } from './pages/Settings';
import { Playground } from './pages/Playground';
import { Compare } from './pages/Compare';
import { CommandPalette } from './components/CommandPalette';
import { BackendGate } from './components/BackendGate';
import { Memory } from './pages/Memory';
import { Plugins } from './pages/Plugins';
import { PluginDetail } from './pages/plugins/PluginDetail';
import { pluginRoutes } from './plugins/pages';
import { PluginPage } from './plugins/PluginPage';
import { MenuEditor } from './pages/MenuEditor';
import { Debug } from './pages/Debug';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { getStats } from './api/oracle';
import { setVaultRepo } from './utils/docDisplay';
import { installUiErrorCapture } from './lib/ui-error-bus';
import { McpPage } from './pages/mcp/McpPage';
import { McpToolDetailPage } from './pages/mcp/McpToolDetailPage';
import { StatusPage } from './pages/status/StatusPage';
import { MetricsPage } from './pages/metrics/MetricsPage';
import { MemoryTiers } from './pages/memory-tiers/MemoryTiers';
import { TierEditor } from './pages/memory-tiers/TierEditor';
import { VectorArea } from './pages/vector/VectorArea';
import { Storage } from './pages/storage/Storage';
import { AuditPage } from './pages/audit/AuditPage';
import { FederationPage } from './pages/federation/FederationPage';

// Protected route wrapper
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, authEnabled, isLoading } = useAuth();
  const location = useLocation();
  const base = useBase();

  // The page's frame in grey, on the same grid, instead of a bare "Loading..." (Nat 2026-11-30).
  if (isLoading) return <PageSkeleton />;

  if (authEnabled && !isAuthenticated) {
    return <Navigate to={withBase(base, '/login')} state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

// ⌘K command palette — shared by standalone and combined mounts.
function CommandPaletteHotkey() {
  const [showCmdK, setShowCmdK] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowCmdK(s => !s);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  if (!showCmdK) return null;
  return <CommandPalette onClose={() => setShowCmdK(false)} />;
}

// Standalone chrome (the header, or the sidebar when the user chose it): none on /login (relative to the active base),
// and none when the host app draws its own (apps/all passes header=false).
function StandaloneChrome({ header, children }: { header: boolean; children: React.ReactNode }) {
  const location = useLocation();
  const base = useBase();
  const isLoginPage = location.pathname === withBase(base, '/login');
  return <StudioShell bare={!header || isLoginPage}>{children}</StudioShell>;
}

/**
 * StudioRoutes — the named, relativized routes fragment.
 *
 * - No <BrowserRouter>: nested under <Route path="/studio/*"> in combined mode,
 *   or under root standalone.
 * - When `header` is true (standalone), renders the conditional <Header/>
 *   (hidden on /login). apps/all omits it and renders one unified header.
 * - Includes the ⌘K CommandPalette in both modes.
 */
export function StudioRoutes({ header = false }: { header?: boolean }) {
  useEffect(() => {
    installUiErrorCapture(); // app-wide client-error capture for HUGINN (/__debug)
    // Skip while manually disconnected — BackendGate promises not to probe
    // any host until the user hits Connect, and this call runs above the
    // gate (HUGINN's /__debug must stay reachable even when disconnected).
    if (isManuallyDisconnected()) return;
    getStats().then(stats => {
      if (stats.vault_repo) setVaultRepo(stats.vault_repo);
    }).catch(() => {});
  }, []);

  return (
    <Routes>
      {/* HUGINN — secret observability page. No menu entry (URL-only), and
          mounted OUTSIDE BackendGate + AuthProvider so it stays reachable even
          when the backend is down — debugging that is the whole point. */}
      <Route path="__debug" element={<Debug />} />
      <Route path="debug" element={<Debug />} />
      <Route path="*" element={<GatedStudio header={header} />} />
    </Routes>
  );
}

function GatedStudio({ header }: { header: boolean }) {
  return (
    <BackendGate>
      <AuthProvider>
        <StandaloneChrome header={header}>
        <CommandPaletteHotkey />
        <Routes>
          <Route path="login" element={<Login />} />
          <Route index element={<RequireAuth><HomeRoute /></RequireAuth>} />
          <Route path="system/summary" element={<RequireAuth><Overview /></RequireAuth>} />
          <Route path="doc/:id" element={<RequireAuth><DocDetail /></RequireAuth>} />
          <Route path="search" element={<RequireAuth><Search /></RequireAuth>} />
          <Route path="feed" element={<RequireAuth><Feed /></RequireAuth>} />
          {/* Connect my AI: NOT behind RequireAuth. Who may have a token is the server's call (the Tailscale identity, or an invite link), and a person shared in from another tailnet has no Studio login. */}
          <Route path="connect" element={<Connect />} />
          <Route path="playground" element={<RequireAuth><Playground /></RequireAuth>} />
          <Route path="compare" element={<RequireAuth><Compare /></RequireAuth>} />
          {/* Memory hosts every data-backed view of the corpus (Map / Planets /
              Map 3D / Graph 3D) behind one switcher; ?view= selects. */}
          <Route path="map" element={<RequireAuth><Memory /></RequireAuth>} />
          <Route path="graph" element={<GraphRedirect />} />
          <Route path="graph3d" element={<GraphRedirect />} />
          {/* History dissolved (2026-12-08): its pages are tiers of Memory; the old URLs keep working. */}
          <Route path="handoff" element={<MemoryRedirect tier="handoff" />} />
          <Route path="evolution" element={<MemoryRedirect tier="superseded" />} />
          <Route path="learn" element={<MemoryRedirect tier="learning" panel />} />
          <Route path="activity" element={<RequireAuth><Activity /></RequireAuth>} />
          <Route path="traces" element={<RequireAuth><Traces /></RequireAuth>} />
          <Route path="traces/:id" element={<RequireAuth><Traces /></RequireAuth>} />
          <Route path="superseded" element={<MemoryRedirect tier="superseded" />} />
          <Route path="memory" element={<RequireAuth><MemoryTiers /></RequireAuth>} />
          <Route path="plugins" element={<RequireAuth><Plugins /></RequireAuth>} />
          <Route path="plugins/:name" element={<RequireAuth><PluginDetail /></RequireAuth>} />
          {/* Pages of plugins that can be off, each behind its plugin's gate (frontend/src/plugins/pages.tsx). */}
          {pluginRoutes((page) => <RequireAuth>{page}</RequireAuth>)}
          <Route path="settings" element={<RequireAuth><Settings /></RequireAuth>} />
          <Route path="settings/tiers" element={<RequireAuth><TierEditor /></RequireAuth>} />
          <Route path="menu" element={<RequireAuth><MenuEditor /></RequireAuth>} />
          <Route path="tools/mcp" element={<RequireAuth><McpPage /></RequireAuth>} />
          <Route path="tools/mcp/:name" element={<RequireAuth><McpToolDetailPage /></RequireAuth>} />
          <Route path="status" element={<RequireAuth><StatusPage /></RequireAuth>} />
          <Route path="tools/metrics" element={<RequireAuth><MetricsPage /></RequireAuth>} />
          <Route path="tools/config" element={<RequireAuth><McpPage /></RequireAuth>} />
          <Route path="vector/*" element={<RequireAuth><VectorArea /></RequireAuth>} />
          <Route path="storage" element={<RequireAuth><Storage /></RequireAuth>} />
          <Route path="audit" element={<RequireAuth><AuditPage /></RequireAuth>} />
          <Route path="federation" element={<RequireAuth><FederationPage /></RequireAuth>} />
          {/* A page an installed plugin declares at a path of its own (plugin.json pages[].path), found in the catalog. */}
          <Route path="*" element={<RequireAuth><PluginPage /></RequireAuth>} />
        </Routes>
        </StandaloneChrome>
      </AuthProvider>
    </BackendGate>
  );
}

// Base-aware redirect from an old page (/superseded, /evolution, /handoff, /learn) to its tier of Memory; /learn also opens the New note panel (&new=1).
function MemoryRedirect({ tier, panel = false }: { tier: string; panel?: boolean }) {
  const base = useBase();
  return <Navigate to={withBase(base, `/memory?tier=${tier}${panel ? '&new=1' : ''}`)} replace />;
}

// Base-aware redirect for legacy /graph and /graph3d -> /map.
function GraphRedirect() {
  const base = useBase();
  return <Navigate to={withBase(base, '/map')} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <BasePathProvider value="">
        <StudioRoutes header />
        <BuildFooter />
      </BasePathProvider>
    </BrowserRouter>
  );
}

/** Oracle mode lands on the Feed (Nat 2026-12-22: Feed first; it has the search box); Advanced draws Home (search, totals, Activity); the old Summary is /system/summary. */
function HomeRoute() {
  const [mode] = useStudioMode();
  return mode === 'oracle' ? <Navigate to="feed" replace /> : <Home />;
}
