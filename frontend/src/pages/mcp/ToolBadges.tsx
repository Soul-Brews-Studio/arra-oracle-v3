import { groupLabel, mcpToolSourceLabel, sourceKind, toolMode, type McpTool } from './toolView';

// daisyUI badge-sm (trial 2026-12-07): one height for every badge, 20px, from the theme's size unit
const BADGE = 'badge badge-sm font-mono text-[10px]';

export function ToolBadges({ tool }: { tool: McpTool }) {
  const mode = toolMode(tool);
  const modeTone = mode === 'write'
    ? 'text-warning bg-warning/10 border-warning/25'
    : 'text-success bg-success/10 border-success/25';
  const sourceTone = sourceKind(tool) === 'plugin'
    ? 'text-[#c084fc] bg-[#c084fc]/10 border-[#c084fc]/25'
    : 'text-accent bg-accent/10 border-accent/25';
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className={`${BADGE} text-white/50 bg-white/[0.05] border-white/[0.08]`}>{groupLabel(tool)}</span>
      <span className={`${BADGE} ${modeTone}`}>{mode}</span>
      <span className={`${BADGE} ${sourceTone}`}>{mcpToolSourceLabel(tool)}</span>
    </span>
  );
}

export function RetryButton({ onClick, label = 'Retry' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn btn-sm border-border bg-transparent font-mono text-xs font-normal text-text-secondary hover:border-border-hover hover:text-text-primary"
    >
      {label}
    </button>
  );
}
