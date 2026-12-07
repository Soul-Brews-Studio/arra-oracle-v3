import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, PageHeader, PageShell, PageSkeleton, Segmented } from '@ui-oracle/shared-ui';
import {
  filterMcpTools, groupLabel, isSourceFilter, mcpToolSourceCounts,
  type McpTool, type McpToolSourceFilter,
} from './toolView';
import { RetryButton } from './ToolBadges';
import { McpGroups } from './McpGroups';
import { useToolConfig } from '../tools-config/useToolConfig';
import { servedSummary } from '../tools-config/toolsConfigModel';
import { AlwaysOn, SourceBanner } from '../tools-config/ToolsConfigParts';
import { useMcpTools, type ToolFetcher } from './useMcpTools';

export function McpPage({ fetcher, initialTools }: { fetcher?: ToolFetcher; initialTools?: McpTool[] } = {}) {
  const { tools, state, error, reload } = useMcpTools(fetcher, initialTools);
  const tc = useToolConfig(!fetcher && !initialTools);
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState(params.get('q') ?? params.get('query') ?? '');
  const sourceParam = params.get('source');
  const source: McpToolSourceFilter = isSourceFilter(sourceParam) ? sourceParam : 'all';

  // Keep q/source in the URL so a filtered view is shareable (retired UI's "Share tool view").
  function syncUrl(q: string, s: McpToolSourceFilter) {
    const next = new URLSearchParams();
    if (q.trim()) next.set('q', q.trim());
    if (s !== 'all') next.set('source', s);
    setParams(next, { replace: true });
  }

  const visible = useMemo(() => filterMcpTools(tools, filter, source), [tools, filter, source]);
  const counts = useMemo(() => mcpToolSourceCounts(tools), [tools]);
  const groups = useMemo(() => new Set(tools.map(groupLabel)).size, [tools]);
  const loading = state === 'loading';
  const subtitle = state === 'ready'
    ? `${tc.config ? `${servedSummary(tc.config)} · ` : `${tools.length} tools · `}${groups} groups · ${counts.core} core · ${counts.plugin} plugin`
    : 'Live tool schemas from /api/mcp/tools';

  return (
    <PageShell width="wide">
      <PageHeader
        title="MCP Tools"
        subtitle={subtitle}
        actions={<RetryButton label={loading ? 'Loading…' : 'Reload'} onClick={() => { void reload(); void tc.refresh(); }} />}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="search"
          aria-label="Filter MCP tools"
          value={filter}
          onChange={(e) => { setFilter(e.target.value); syncUrl(e.target.value, source); }}
          placeholder="Filter tools, groups, descriptions…"
          className="flex-1 rounded-lg border border-border bg-bg-card px-4 py-2.5 font-mono text-sm text-text-primary outline-none placeholder:text-text-muted focus:border-accent"
        />
        <Segmented
          label="Tool source"
          value={source}
          onChange={(key) => syncUrl(filter, isSourceFilter(key) ? key : 'all')}
          items={[
            { key: 'all', label: `All ${tools.length}` },
            { key: 'core', label: `Core ${counts.core}` },
            { key: 'plugin', label: `Plugin ${counts.plugin}` },
          ]}
        />
      </div>

      {loading && <PageSkeleton blocks={4} />}
      {state === 'error' && (
        <EmptyState title="Could not load MCP tools.">
          <p className="mb-3 font-mono text-xs text-red-400">{error}</p>
          <RetryButton onClick={() => void reload()} />
        </EmptyState>
      )}
      {state === 'ready' && !visible.length && (
        <EmptyState title={tools.length ? 'No MCP tools matched.' : 'This server advertises no MCP tools.'}>
          {tools.length ? 'Clear the filter or switch the source to see core and plugin tools.' : null}
        </EmptyState>
      )}
      {state === 'ready' && visible.length > 0 && (
        <>
          <p className="mb-3 font-mono text-xs text-text-muted" aria-live="polite">{visible.length}/{tools.length} shown</p>
          <McpGroups tools={visible} config={tc.config} busy={tc.busy} onSubmit={(enabled) => void tc.submit(enabled)} />
        </>
      )}
      {tc.error && <p className="mt-6 rounded-lg border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-300">Tool switches: {tc.error}</p>}
      {tc.saved && <p className="mt-6 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-300">{tc.saved}</p>}
      {tc.config && state === 'ready' && (
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <SourceBanner config={tc.config} />
          <AlwaysOn tools={tc.config.always_on_tools} />
        </div>
      )}
    </PageShell>
  );
}

export default McpPage;
