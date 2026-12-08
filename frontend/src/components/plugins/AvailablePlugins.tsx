import { useState } from 'react';
import { installAvailable, providesValues, useAvailable, withProvides, type AvailablePlugin } from '../../plugins/available';
import { ProvidesFilter } from './ProvidesFilter';

/**
 * The Plugins page's Available tab: plugins listed in the static plugin index that are not installed. Install clones
 * the repo through the same route as the MCP tool oracle_plugin_install; the plugin arrives off, so turn it on in the
 * Installed tab. Nothing in the index is trusted: the server validates the repo's own plugin.json. When the index
 * cannot be fetched the last copy is shown, with the reason.
 */
const CHIP = 'rounded border border-border px-1.5 py-0.5 text-[11px] leading-4 whitespace-nowrap text-text-secondary';

function Row({ plugin, busy, onInstall }: { plugin: AvailablePlugin; busy: boolean; onInstall: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-text-primary">{plugin.name}</span>
          {plugin.provides.map((value) => <span key={value} className={CHIP}>{value}</span>)}
          {plugin.minArra && <span className={CHIP}>arra {plugin.minArra}+</span>}
        </div>
        <p className="mt-0.5 truncate text-xs text-text-secondary">{plugin.description || '-'}</p>
        <p className="mt-0.5 font-mono text-[11px] text-text-muted">{plugin.source}</p>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={onInstall}
        className="shrink-0 rounded-lg border border-accent/60 bg-accent/15 px-3 py-1 text-xs font-medium text-text-primary hover:bg-accent/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
      >
        {busy ? 'Installing…' : 'Install'}
      </button>
    </li>
  );
}

export function AvailablePlugins({ provides, onPick, onNote, onError }: {
  provides: string | null;
  onPick: (value: string | null) => void;
  onNote: (note: string | null) => void;
  onError: (error: string | null) => void;
}) {
  const { answer, reload } = useAvailable(true);
  const [busy, setBusy] = useState<string | null>(null);
  if (!answer) return <p className="text-sm text-text-muted">Loading the plugin index…</p>;
  const shown = withProvides(answer.plugins, provides);
  const counts = Object.fromEntries(providesValues(answer.plugins).map((value) => [value, withProvides(answer.plugins, value).length]));

  async function install(plugin: AvailablePlugin) {
    setBusy(plugin.name);
    onError(null);
    onNote(null);
    try {
      const result = await installAvailable(plugin.source);
      onNote(`${result.name} is installed${result.enabled ? '' : ' and off: turn it on in the Installed tab'}`);
      await reload();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      {answer.warnings.map((warning) => <p key={warning} role="status" className="mb-2 text-xs text-amber-300">{warning}</p>)}
      <ProvidesFilter values={providesValues(answer.plugins)} counts={counts} total={answer.plugins.length} picked={provides} onPick={onPick} />
      {shown.length ? (
        <ul className="divide-y divide-border/60 rounded-xl border border-border bg-bg-elevated/40">
          {shown.map((plugin) => <Row key={plugin.name} plugin={plugin} busy={busy === plugin.name} onInstall={() => void install(plugin)} />)}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">
          {answer.plugins.length ? 'No available plugin provides that.' : 'No plugins to install: the index is empty or could not be fetched.'}
        </p>
      )}
      {answer.index && <p className="mt-2 text-[11px] text-text-muted">Index: {answer.index.url} ({answer.index.from}{answer.index.fetchedAt ? `, fetched ${new Date(answer.index.fetchedAt).toLocaleString()}` : ''})</p>}
    </div>
  );
}
