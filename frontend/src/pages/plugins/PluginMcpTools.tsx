import { Link } from 'react-router-dom';
import { useT } from '@ui-oracle/shared-ui';
import type { CatalogPlugin, PluginMcpTool } from '../../plugins/catalog';
import { mcpToolPath } from '../mcp/toolView';

/** The values of an `action` enum in a tool's inputSchema (library: books, book, chapter, ...), or none. */
export function toolActions(tool: PluginMcpTool): string[] {
  const schema = tool.inputSchema as { properties?: { action?: { enum?: unknown } } } | undefined;
  const values = schema?.properties?.action?.enum;
  return Array.isArray(values) ? values.map(String) : [];
}

/** The first sentence of a description, cut to about 160 characters. */
export function firstSentence(text = ''): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const end = flat.search(/[.!?](\s|$)/);
  const sentence = end >= 0 ? flat.slice(0, end + 1) : flat;
  return sentence.length > 160 ? `${sentence.slice(0, 157).trimEnd()}...` : sentence;
}

/** "MCP tools" on a plugin's page: each tool the plugin adds, linked to its page in the MCP tools browser. */
export function PluginMcpTools({ plugin }: { plugin: CatalogPlugin }) {
  const t = useT();
  const tools = plugin.mcpTools ?? [];
  return (
    <section aria-labelledby="mcp-tools-title" className="mb-8">
      <h2 id="mcp-tools-title" className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-secondary">{t('plugin.mcp.title')}</h2>
      {tools.length === 0 ? <p className="text-sm text-text-muted">{t('plugin.mcp.none')}</p> : (
        <ul className="divide-y divide-border/60 rounded-xl border border-border bg-bg-elevated/40">
          {tools.map((tool) => (
            <li key={tool.name} data-mcp-tool={tool.name} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={mcpToolPath(tool.name)} className="font-mono text-sm font-semibold text-text-primary hover:text-accent">{tool.name}</Link>
                {tool.group && <span className="rounded border border-border px-1.5 py-0.5 text-[11px] leading-4 text-text-muted">{tool.group}</span>}
              </div>
              {tool.description && <p className="mt-0.5 text-xs text-text-secondary">{firstSentence(tool.description)}</p>}
              {toolActions(tool).length > 0 && (
                <p className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="text-[11px] text-text-muted">{t('plugin.mcp.actions')}</span>
                  {toolActions(tool).map((action) => <span key={action} data-action={action} className="rounded border border-border px-1.5 py-0.5 font-mono text-[11px] leading-4 text-text-secondary">{action}</span>)}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
