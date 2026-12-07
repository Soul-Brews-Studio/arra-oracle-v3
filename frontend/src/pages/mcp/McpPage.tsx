import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppLink, EmptyState, PageHeader, PageShell, PageSkeleton, Segmented } from '@ui-oracle/shared-ui';
import {
  filterMcpTools, groupLabel, isSourceFilter, mcpToolPath, mcpToolSourceCounts,
  type McpTool, type McpToolSourceFilter,
} from './toolView';
import { RetryButton, ToolBadges } from './ToolBadges';
import { useMcpTools, type ToolFetcher } from './useMcpTools';

function ToolCard({ tool }: { tool: McpTool }) {
  return (
    <AppLink
      to={mcpToolPath(tool.name)}
      aria-label={`Open schema detail for ${tool.name}`}
      className="block px-4 py-3 no-underline transition-colors hover:bg-white/[0.03]"
    >
      <div className="mb-1 flex flex-wrap items-center gap-2.5">
        <span className="break-all font-mono text-sm font-bold text-white">{tool.name}</span>
        <ToolBadges tool={tool} />
      </div>
      <p className="line-clamp-2 text-sm text-text-secondary">{tool.description || 'No description supplied.'}</p>
    </AppLink>
  );
}

export function McpPage({ fetcher, initialTools }: { fetcher?: ToolFetcher; initialTools?: McpTool[] } = {}) {
  const { tools, state, error, reload } = useMcpTools(fetcher, initialTools);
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
    ? `${tools.length} tools · ${groups} groups · ${counts.core} core · ${counts.plugin} plugin`
    : 'Live tool schemas from /api/mcp/tools';

  return (
    <PageShell width="wide">
      <PageHeader
        title="MCP Tools"
        subtitle={subtitle}
        actions={<RetryButton label={loading ? 'Loading…' : 'Reload'} onClick={() => void reload()} />}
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
          {/* one bordered list with dividers, like Plugins (grid review 2026-12-07): 45 separate cards made a 5,000 px page */}
          <div role="list" aria-label="MCP tool results" className="divide-y divide-border/60 rounded-xl border border-border bg-bg-elevated/40">
            {visible.map((tool) => (
              <div role="listitem" key={`${tool.source ?? 'core'}:${tool.name}`}><ToolCard tool={tool} /></div>
            ))}
          </div>
        </>
      )}
    </PageShell>
  );
}

export default McpPage;
