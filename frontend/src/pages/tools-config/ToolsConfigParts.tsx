import { UI } from '@ui-oracle/shared-ui';
import type { ToolConfig } from './toolsConfigModel';

const CARD = `${UI.card} mb-6`;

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
