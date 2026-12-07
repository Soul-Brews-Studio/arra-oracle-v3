import { AppLink } from '@ui-oracle/shared-ui';
import { groupState, toggleGroup, toggleTool, type ToolConfig } from '../tools-config/toolsConfigModel';
import { mcpToolPath, type McpTool } from './toolView';
import { ToolBadges } from './ToolBadges';

/**
 * The MCP tools list, one block per tool group, each tool with its served switch (what was the Tools config page).
 * Tools in no switchable group (the guide, plugin tools) come last under "other". Rows follow the grid review of
 * 2026-12-07: one bordered list with dividers, `px-4 py-3`, sans description.
 */
const STATE_LABEL = { all: 'all on', some: 'partial', none: 'all off' } as const;
const LIST = 'divide-y divide-border/60 rounded-xl border border-border bg-bg-elevated/40';

function ToolRow({ tool, served, busy, onToggle }: { tool: McpTool; served?: boolean; busy: boolean; onToggle?: () => void }) {
  return (
    <div role="listitem" className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-white/[0.03]">
      <AppLink to={mcpToolPath(tool.name)} aria-label={`Open schema detail for ${tool.name}`} className="min-w-0 flex-1 no-underline">
        <div className="mb-1 flex flex-wrap items-center gap-2.5">
          <span className={`break-all font-mono text-sm font-bold ${served === false ? 'text-white/40' : 'text-white'}`}>{tool.name}</span>
          <ToolBadges tool={tool} />
        </div>
        <p className="line-clamp-2 text-sm text-text-secondary">{tool.description || 'No description supplied.'}</p>
      </AppLink>
      {onToggle && (
        <button
          type="button"
          role="switch"
          aria-checked={!!served}
          aria-label={`${served ? 'Stop serving' : 'Serve'} ${tool.name}`}
          disabled={busy}
          onClick={onToggle}
          className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${served ? 'border-accent/60 bg-accent/30' : 'border-border bg-white/[0.04]'}`}
        >
          <span className={`absolute top-0.5 rounded-full transition-all ${served ? 'left-[22px] bg-accent' : 'left-0.5 bg-white/40'}`} style={{ width: 18, height: 18 }} />
        </button>
      )}
    </div>
  );
}

export function McpGroups({ tools, config, busy, onSubmit }: {
  tools: McpTool[];
  config: ToolConfig | null;
  busy: boolean;
  onSubmit: (enabled: string[]) => void;
}) {
  const groupOf = new Map<string, string>();
  for (const g of config?.groups ?? []) for (const t of g.tools) groupOf.set(t.name, g.group);
  const served = (name: string) => (config ? config.enabled_tools.includes(name) : undefined);
  const sections = (config?.groups ?? []).map((g) => ({ key: g.group, tools: tools.filter((t) => groupOf.get(t.name) === g.group) }));
  const rest = tools.filter((t) => !groupOf.has(t.name));
  if (!config) sections.length = 0;

  return (
    <div className="flex flex-col gap-8">
      {sections.filter((s) => s.tools.length).map(({ key, tools: list }) => {
        const state = groupState(config!, key), count = config!.groups.find((g) => g.group === key)?.tools.length ?? 0;
        return (
          <section key={key} aria-label={`${key} tools`}>
            <div className="mb-3 flex items-end justify-between gap-4">
              <h2 className="font-mono text-sm font-semibold text-text-primary">
                {key} <span className="ml-2 font-sans text-xs font-normal text-text-muted">{count} tools · {STATE_LABEL[state]}</span>
              </h2>
              <button
                type="button"
                disabled={busy}
                onClick={() => onSubmit(toggleGroup(config!, key))}
                className="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs text-text-secondary transition-colors hover:border-accent hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {state === 'none' ? `Serve all ${key}` : `Stop all ${key}`}
              </button>
            </div>
            <div role="list" aria-label={`${key} tools`} className={LIST}>
              {list.map((tool) => (
                <ToolRow key={tool.name} tool={tool} served={served(tool.name)} busy={busy} onToggle={() => onSubmit(toggleTool(config!, tool.name))} />
              ))}
            </div>
          </section>
        );
      })}
      {rest.length > 0 && (
        <section aria-label="other tools">
          <h2 className="mb-3 font-mono text-sm font-semibold text-text-primary">
            {config ? 'other' : 'tools'} <span className="ml-2 font-sans text-xs font-normal text-text-muted">{config ? 'no group switch: the guide and plugin tools' : ''}</span>
          </h2>
          <div role="list" aria-label="MCP tool results" className={LIST}>
            {rest.map((tool) => <ToolRow key={`${tool.source ?? 'core'}:${tool.name}`} tool={tool} busy={busy} />)}
          </div>
        </section>
      )}
    </div>
  );
}
