import { useCallback, useEffect, useState } from 'react';
import { PageHeader, PageShell } from '@ui-oracle/shared-ui';
import { getToolConfig, saveEnabledTools } from '../../api/ops';
import { errorText } from '../status/envelope';
import { servedSummary, toggleGroup, toggleTool, type ToolConfig } from './toolsConfigModel';
import { AlwaysOn, GroupCard, SourceBanner } from './ToolsConfigParts';

const BTN = 'bg-bg-card border border-border text-text-secondary px-4 py-2 rounded-lg cursor-pointer text-[13px] transition-all duration-200 hover:text-text-primary hover:border-accent';

export function ToolsConfigPage() {
  const [config, setConfig] = useState<ToolConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      setConfig(await getToolConfig());
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const submit = useCallback(async (enabled: string[]) => {
    setError('');
    setSaved('');
    setBusy(true);
    try {
      const next = await saveEnabledTools(enabled);
      setConfig(next);
      setSaved(`Saved — ${next.enabled_tools.length} tools enabled.`);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  return (
    <PageShell width="reading">
      <PageHeader
        title="Tools config"
        subtitle={config ? `${servedSummary(config)} · changes apply without a restart (the config file is watched)` : 'Which MCP tools this oracle serves'}
        actions={<button type="button" className={BTN} onClick={() => void refresh()} disabled={loading}>Reload</button>}
      />

      {loading && !config && <div className="text-center text-sm text-text-secondary py-12">Loading tool configuration…</div>}
      {error && (
        <div className="px-4 py-3 rounded-lg text-sm mb-6 border border-red-400/25 bg-red-400/10 text-red-300">
          {config ? 'Save failed' : 'Could not load tool configuration'}: {error}
        </div>
      )}
      {saved && (
        <div className="px-4 py-3 rounded-lg text-sm mb-6 border border-emerald-400/25 bg-emerald-400/10 text-emerald-300">{saved}</div>
      )}

      {config && (
        <>
          <SourceBanner config={config} />
          {config.groups.map((entry) => (
            <GroupCard
              key={entry.group}
              config={config}
              group={entry.group}
              busy={busy}
              onToggleGroup={(group) => void submit(toggleGroup(config, group))}
              onToggleTool={(name) => void submit(toggleTool(config, name))}
            />
          ))}
          <AlwaysOn tools={config.always_on_tools} />
        </>
      )}
    </PageShell>
  );
}
