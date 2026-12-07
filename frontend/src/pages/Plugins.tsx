import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, PageShell } from '@ui-oracle/shared-ui';
import { changePlugin, TIER_CHIP, TIER_LABEL, useCatalog, type CatalogPlugin, type Tier } from '../plugins/catalog';
import { WasmPlugins } from '../components/plugins/WasmPlugins';

/**
 * Every plugin, by tier (docs/design/everything-is-a-plugin.md): each Studio page, header tab and server feature
 * belongs to one. Turn one on or off here; open it for its settings. Agents do the same with the MCP tools
 * oracle_plugins and oracle_plugin_set. The WASM console that used to be this whole page is its last section.
 */
const TIER_NOTE: Record<Tier, string> = {
  core: 'Ships with arra. The locked ones are needed by every page; the map views can be turned off.',
  standard: 'Ships with arra, on by default, can be turned off.',
  extra: 'Installed in a plugin folder (maw plugin install owner/repo). Most add CLI commands or MCP tools.',
};

const CHIP = 'rounded border px-1.5 py-0.5 text-[11px] leading-4 whitespace-nowrap';

function PluginRow({ plugin, busy, onToggle }: { plugin: CatalogPlugin; busy: boolean; onToggle: () => void }) {
  const tabs = plugin.menu?.length ?? 0;
  const settings = Object.keys(plugin.config).length;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/plugins/${plugin.name}`} className="font-mono text-sm font-semibold text-text-primary hover:text-accent">{plugin.name}</Link>
          <span className={`${CHIP} ${TIER_CHIP[plugin.tier]}`}>{plugin.tier}</span>
          {plugin.source !== 'builtin' && <span className={`${CHIP} border-border text-text-secondary`}>installed{plugin.version ? ` ${plugin.version}` : ''}</span>}
          {plugin.extends && <span className={`${CHIP} border-border text-text-secondary`}>extends {plugin.extends}</span>}
          {plugin.pending && <span className={`${CHIP} border-amber-400/40 text-amber-300`}>{plugin.pending}</span>}
        </div>
        <p className="mt-0.5 truncate text-xs text-text-secondary">{plugin.what || plugin.surfaces.join(', ') || '-'}</p>
        {!plugin.enabled && plugin.why && <p className="mt-0.5 text-xs text-amber-300">off: {plugin.why}</p>}
      </div>
      <span className="w-24 shrink-0 text-right text-xs text-text-muted">
        {tabs ? `${tabs} tab${tabs > 1 ? 's' : ''}` : ''}{tabs && settings ? ', ' : ''}{settings ? `${settings} setting${settings > 1 ? 's' : ''}` : ''}
      </span>
      {plugin.required ? (
        <span className="w-20 shrink-0 text-right text-xs text-text-muted" title={plugin.why}>required</span>
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={plugin.enabled}
          aria-label={`${plugin.name} ${plugin.enabled ? 'on' : 'off'}`}
          disabled={busy}
          onClick={onToggle}
          className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 ${plugin.enabled ? 'border-accent/60 bg-accent/30' : 'border-border bg-bg-card'}`}
        >
          <span className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${plugin.enabled ? 'left-6 bg-accent' : 'left-1 bg-text-muted'}`} />
        </button>
      )}
    </li>
  );
}

export function Plugins() {
  const catalog = useCatalog();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const all = catalog ? [...catalog.values()] : [];
  const on = all.filter((p) => p.enabled).length;

  async function toggle(plugin: CatalogPlugin) {
    setBusy(plugin.name);
    setError(null);
    setNote(null);
    try {
      const result = await changePlugin(plugin.name, { enabled: !plugin.enabled });
      const parts = [`${plugin.name} is ${plugin.enabled ? 'off' : 'on'}`];
      if (result.alsoOff.length) parts.push(`also off: ${result.alsoOff.join(', ')}`);
      if (result.alsoOn.length) parts.push(`also on: ${result.alsoOn.join(', ')}`);
      if (result.restart) parts.push(result.restart);
      setNote(parts.join('; '));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <PageShell width="reading">
      <PageHeader title="Plugins" subtitle={catalog ? `${all.length} plugins, ${on} on, ${all.length - on} off` : 'Loading…'} />
      <p className="mb-6 text-sm text-text-secondary">
        Every page, header tab and server feature belongs to a plugin. A plugin that is off takes its tabs and pages with it.
        Agents use the MCP tools <code>oracle_plugins</code> and <code>oracle_plugin_set</code>.
      </p>
      {note && <p role="status" className="mb-4 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-text-primary">{note}</p>}
      {error && <p role="alert" className="mb-4 text-sm text-red-400">{error}</p>}
      {(['core', 'standard', 'extra'] as Tier[]).map((tier) => {
        const list = all.filter((p) => p.tier === tier);
        if (!list.length) return null;
        return (
          <section key={tier} aria-labelledby={`tier-${tier}`} className="mb-8">
            <h2 id={`tier-${tier}`} className="text-sm font-semibold uppercase tracking-wide text-text-secondary">
              {TIER_LABEL[tier]} <span className="font-normal normal-case text-text-muted">{list.length}</span>
            </h2>
            <p className="mb-2 mt-1 text-xs text-text-muted">{TIER_NOTE[tier]}</p>
            <ul className="divide-y divide-border/60 rounded-xl border border-border bg-bg-elevated/40">
              {list.map((plugin) => <PluginRow key={plugin.name} plugin={plugin} busy={busy === plugin.name} onToggle={() => void toggle(plugin)} />)}
            </ul>
          </section>
        );
      })}
      <WasmPlugins />
    </PageShell>
  );
}
