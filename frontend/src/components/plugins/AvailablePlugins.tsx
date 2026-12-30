import { useState, type ReactNode } from 'react';
import { useT } from '@ui-oracle/shared-ui';
import { installAvailable, providesValues, useAvailable, withProvides, type AvailablePlugin } from '../../plugins/available';
import { emptyMessage } from '../../plugins/available';
import { useCatalog } from '../../plugins/catalog';
import { useIsAdmin } from '../../hooks/useIsAdmin';
import { AvailableRow } from './AvailableRow';
import { IndexStatus } from './IndexStatus';
import { InstallResult } from './InstallResult';
import { ProvidesFilter } from './ProvidesFilter';

/**
 * The Plugins page's Available tab: plugins listed in the static plugin index that are not installed. Install clones
 * the repo through the same route as the MCP tool oracle_plugin_install; the plugin arrives off, so turn it on in the
 * Installed tab. Nothing in the index is trusted: the server validates the repo's own plugin.json. When the index
 * cannot be fetched the last copy is shown, with the reason. Each row (AvailableRow) carries a chip with the index that
 * listed it and the plugins it depends on, and IndexStatus above the list says how each index fared and lets you add or
 * remove one. An install answers with what else it installed and what is off: InstallResult, in the page's note.
 */
export function AvailablePlugins({ provides, onPick, onNote, onError }: {
  provides: string | null;
  onPick: (value: string | null) => void;
  onNote: (note: ReactNode) => void;
  onError: (error: string | null) => void;
}) {
  const t = useT();
  const { answer, reload } = useAvailable(true);
  const catalog = useCatalog();
  const admin = useIsAdmin();
  const [busy, setBusy] = useState<string | null>(null);
  if (!answer) return <p className="text-sm text-text-muted">{t('plugins.available.loading')}</p>;
  const shown = withProvides(answer.plugins, provides);
  const counts = Object.fromEntries(providesValues(answer.plugins).map((value) => [value, withProvides(answer.plugins, value).length]));

  async function install(plugin: AvailablePlugin) {
    setBusy(plugin.name);
    onError(null);
    onNote(null);
    try {
      onNote(<InstallResult result={await installAvailable(plugin.source)} />);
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
      {answer.indexes && <IndexStatus indexes={answer.indexes} onChanged={reload} onNote={onNote} onError={onError} />}
      <ProvidesFilter values={providesValues(answer.plugins)} counts={counts} total={answer.plugins.length} picked={provides} onPick={onPick} />
      {admin && shown.length > 0 && <p data-trust className="mb-2 text-xs text-text-secondary">{t('plugins.available.trust')}</p>}
      {shown.length ? (
        <ul className="divide-y divide-border/60 rounded-xl border border-border bg-bg-elevated/40">
          {shown.map((plugin) => <AvailableRow key={plugin.name} plugin={plugin} listed={answer.plugins} catalog={catalog} busy={busy === plugin.name} admin={admin} onInstall={() => void install(plugin)} />)}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">{emptyMessage(answer)}</p>
      )}
    </div>
  );
}
