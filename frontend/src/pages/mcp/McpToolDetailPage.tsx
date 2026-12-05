import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { AppLink, EmptyState, PageHeader, PageShell, PageSkeleton } from '@ui-oracle/shared-ui';
import {
  groupLabel, routeToolName, schemaText, toolBrowserReturnPath, toolDetailSource, toolMode, type McpTool,
} from './toolView';
import { RetryButton, ToolBadges } from './ToolBadges';
import { useMcpTools, type ToolFetcher } from './useMcpTools';

function Field({ label, value }: { label: string; value?: string }) {
  return (
    <div className="px-5 py-3 border-b border-white/[0.06] last:border-b-0">
      <dt className="font-mono text-[10px] uppercase tracking-wider text-white/35">{label}</dt>
      <dd className="mt-0.5 break-all font-mono text-sm text-white/80">{value || '—'}</dd>
    </div>
  );
}

function ToolSummary({ tool }: { tool: McpTool }) {
  return (
    <section aria-label="Tool summary" className="rounded-xl border border-white/[0.08] overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-white/[0.06]">
        <span className="font-mono font-bold text-white break-all">{tool.name}</span>
        <ToolBadges tool={tool} />
      </div>
      <p className="px-5 py-3 border-b border-white/[0.06] text-sm leading-6 text-text-secondary">
        {tool.description || 'No description supplied.'}
      </p>
      <dl>
        <Field label="group" value={groupLabel(tool)} />
        <Field label="mode" value={toolMode(tool)} />
        <Field label="source" value={toolDetailSource(tool)} />
        <Field label="plugin" value={tool.plugin} />
        <Field label="enabled by default" value={tool.enabledByDefault === undefined ? undefined : String(tool.enabledByDefault)} />
      </dl>
    </section>
  );
}

function ToolSchema({ tool }: { tool: McpTool }) {
  return (
    <section aria-label="Input schema" className="rounded-xl border border-white/[0.08] overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-3 border-b border-white/[0.06]">
        <span className="font-mono text-xs font-bold text-white/70">Input schema</span>
        <span className="font-mono text-[10px] text-white/30">as advertised by /api/mcp/tools</span>
      </div>
      <pre className="max-h-[36rem] overflow-auto px-5 py-4 text-xs leading-relaxed text-white/60 whitespace-pre">
        {schemaText(tool)}
      </pre>
    </section>
  );
}

export function McpToolDetailPage({ fetcher, initialTools }: { fetcher?: ToolFetcher; initialTools?: McpTool[] } = {}) {
  const toolName = routeToolName(useParams().name);
  const { tools, state, error, reload } = useMcpTools(fetcher, initialTools);
  const tool = useMemo(() => tools.find((t) => t.name === toolName), [tools, toolName]);

  const back = (
    <AppLink
      to={toolBrowserReturnPath(tool)}
      className="rounded-lg border border-border px-3 py-1.5 font-mono text-xs text-text-secondary no-underline transition-colors hover:border-border-hover hover:text-text-primary"
    >
      ← MCP tools
    </AppLink>
  );

  return (
    <PageShell width="reading">
      <PageHeader title={toolName || 'MCP tool'} subtitle="MCP tool metadata and input schema" actions={back} />

      {state === 'loading' && <PageSkeleton blocks={2} />}
      {state === 'error' && (
        <EmptyState title="Could not load MCP tool details.">
          <p className="mb-3 font-mono text-xs text-red-400">{error}</p>
          <RetryButton onClick={() => void reload()} />
        </EmptyState>
      )}
      {state === 'ready' && !tool && (
        <EmptyState title="No tool found">No MCP tool named “{toolName}” on this server.</EmptyState>
      )}
      {state === 'ready' && tool && (
        <div className="flex flex-col gap-4">
          <ToolSummary tool={tool} />
          <ToolSchema tool={tool} />
        </div>
      )}
    </PageShell>
  );
}

export default McpToolDetailPage;
