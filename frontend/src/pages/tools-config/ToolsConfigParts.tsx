import { groupState, type ToolConfig } from './toolsConfigModel';

const STATE_LABEL = { all: 'all on', some: 'partial', none: 'all off' } as const;
const CARD = 'bg-bg-card border border-border rounded-xl p-4 md:p-6 mb-6';

export function SourceBanner({ config }: { config: ToolConfig }) {
  return (
    <div className={CARD}>
      <h2 className="text-lg font-semibold text-text-primary mb-2">Config source</h2>
      <p className="break-all font-mono text-sm text-white/80">{config.config_path || 'not resolved'}</p>
      <p className="mt-2 text-[13px] text-text-secondary">
        {config.config_exists ? 'This file exists and is the one a save writes to.' : 'No file yet — saving creates it.'}{' '}
        Lookup is first-match-wins, so a repo-root <code className="bg-bg-primary px-1.5 py-0.5 rounded text-[12px]">arra.config.json</code> shadows the global one entirely.
      </p>
      {config.env_override && (
        <p className="mt-4 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-sm text-amber-300">
          <strong>Environment override active.</strong> ORACLE_ENABLED_TOOLS or ORACLE_DISABLED_TOOLS is set, and the
          environment beats the file — saving here will not change the tools actually served until you unset it.
        </p>
      )}
    </div>
  );
}

const CHIP = 'flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono border transition-all';

export function GroupCard({ config, group, busy, onToggleGroup, onToggleTool }: {
  config: ToolConfig;
  group: string;
  busy: boolean;
  onToggleGroup: (group: string) => void;
  onToggleTool: (name: string) => void;
}) {
  const entry = config.groups.find((g) => g.group === group);
  if (!entry) return null;
  const state = groupState(config, group);
  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-text-primary font-mono">{group}</h2>
          <p className="text-[13px] text-text-secondary mt-1">
            {entry.tools.length} tool{entry.tools.length === 1 ? '' : 's'} · {STATE_LABEL[state]}
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => onToggleGroup(group)}
          className="border border-border bg-bg-secondary text-text-secondary px-4 py-2 rounded-md text-[13px] font-medium cursor-pointer transition-all duration-200 hover:text-text-primary hover:border-accent disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {state === 'none' ? `Enable ${group}` : `Disable ${group}`}
        </button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {entry.tools.map((tool) => (
          <button
            key={tool.name}
            type="button"
            disabled={busy}
            aria-pressed={tool.enabled}
            onClick={() => onToggleTool(tool.name)}
            className={`${CHIP} cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              tool.enabled
                ? 'border-[#64b5f6]/30 text-[#64b5f6] bg-[#64b5f6]/10 hover:bg-[#64b5f6]/20'
                : 'border-white/[0.08] text-white/40 bg-white/[0.02] hover:text-white/70'
            }`}
          >
            <span aria-hidden="true">{tool.enabled ? '●' : '○'}</span>{tool.name}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AlwaysOn({ tools }: { tools: string[] }) {
  if (tools.length === 0) return null;
  return (
    <div className={CARD}>
      <h2 className="text-lg font-semibold text-text-primary mb-2">On by default</h2>
      <p className="text-[13px] text-text-secondary">
        These belong to no group, so group switches do not reach them. They are still disableable individually.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {tools.map((name) => (
          <span key={name} className={`${CHIP} border-white/[0.08] text-white/70 bg-white/[0.03]`}>{name}</span>
        ))}
      </div>
    </div>
  );
}
