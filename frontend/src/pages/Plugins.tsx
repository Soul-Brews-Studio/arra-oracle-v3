import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader, PageShell, useT, ZEBRA_ROW } from '@ui-oracle/shared-ui';
import { useIsAdmin } from '../hooks/useIsAdmin';
import { TIER_CHIP, useCatalog, type CatalogPlugin, type Tier } from '../plugins/catalog';
import { changeOrForce } from '../plugins/needed';
import { AvailablePlugins } from '../components/plugins/AvailablePlugins';
import { ProvidesFilter } from '../components/plugins/ProvidesFilter';
import { WasmPlugins } from '../components/plugins/WasmPlugins';
import { providesValues, withProvides } from '../plugins/available';

/**
 * Every plugin, by tier (docs/design/everything-is-a-plugin.md): each Studio page, header tab and server feature
 * belongs to one. Turn one on or off here; open it for its settings. Agents do the same with the MCP tools
 * oracle_plugins and oracle_plugin_set. The WASM console that used to be this whole page is its last section.
 * Turning off a plugin that others need asks first (plugins/needed.ts); the note also carries what an install did.
 */
const CHIP = 'rounded border px-1.5 py-0.5 text-[11px] leading-4 whitespace-nowrap';

export function PluginRow({ plugin, busy, onToggle, admin = true }: { plugin: CatalogPlugin; busy: boolean; onToggle: () => void; admin?: boolean }) {
  const t = useT();
  const tabs = plugin.menu?.length ?? 0;
  const settings = Object.keys(plugin.config).length;
  const mcp = plugin.mcpTools?.length ?? 0;
  return (
    <li className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 ${ZEBRA_ROW}`}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/plugins/${plugin.name}`} className="font-mono text-sm font-semibold text-text-primary hover:text-accent">{plugin.name}</Link>
          <span className={`${CHIP} ${TIER_CHIP[plugin.tier]}`}>{plugin.tier}</span>
          {plugin.source !== 'builtin' && <span className={`${CHIP} border-border text-text-secondary`}>{t('plugins.row.installed')}{plugin.version ? ` ${plugin.version}` : ''}</span>}
          {plugin.extends && <span className={`${CHIP} border-border text-text-secondary`}>{t('plugins.row.extends', { name: plugin.extends })}</span>}
          {plugin.provides.map((value) => <span key={value} className={`${CHIP} border-border text-text-muted`}>{value}</span>)}
          {mcp > 0 && <span data-mcp-count className={`${CHIP} border-border text-text-secondary`}>{t('plugins.row.mcp', { count: mcp })}</span>}
          {plugin.pending && <span className={`${CHIP} border-amber-400/40 text-amber-300`}>{plugin.pending}</span>}
        </div>
        <p className="mt-0.5 truncate text-xs text-text-secondary">{plugin.what || plugin.surfaces.join(', ') || '-'}</p>
        {!plugin.enabled && plugin.why && <p className="mt-0.5 text-xs text-amber-300">{t('plugins.row.off', { why: plugin.why })}</p>}
      </div>
      <span className="w-24 shrink-0 text-right text-xs text-text-muted">
        {tabs ? t('plugins.row.tabs', { count: tabs }) : ''}{tabs && settings ? t('common.comma') : ''}{settings ? t('plugins.row.settings', { count: settings }) : ''}
      </span>
      {plugin.required ? (
        <span className="w-20 shrink-0 text-right text-xs text-text-muted" title={plugin.why}>{t('plugins.row.required')}</span>
      ) : !admin ? (
        <span data-admin-only className="w-20 shrink-0 text-right text-xs text-text-muted">{plugin.enabled ? t('common.on') : t('common.off')}</span>
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={plugin.enabled}
          aria-label={t(plugin.enabled ? 'plugins.row.switchOn' : 'plugins.row.switchOff', { name: plugin.name })}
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
  const t = useT();
  const tierLabel: Record<Tier, string> = { core: t('plugins.tier.core'), standard: t('plugins.tier.standard'), extra: t('plugins.tier.extra') };
  const tierNote: Record<Tier, string> = { core: t('plugins.tierNote.core'), standard: t('plugins.tierNote.standard'), extra: t('plugins.tierNote.extra') };
  const catalog = useCatalog();
  const admin = useIsAdmin();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<ReactNode>(null);
  const [error, setError] = useState<string | null>(null);
  const [params] = useSearchParams();
  // `/plugins?tab=available` opens the Available tab: the moved-to-plugin hints and the "no view" cards link here.
  const [tab, setTab] = useState<'installed' | 'available'>(params.get('tab') === 'available' ? 'available' : 'installed');
  const [provides, setProvides] = useState<string | null>(null);
  const everyPlugin = catalog ? [...catalog.values()] : [];
  const all = withProvides(everyPlugin, provides);
  const on = everyPlugin.filter((p) => p.enabled).length;

  async function toggle(plugin: CatalogPlugin) {
    setBusy(plugin.name);
    setError(null);
    setNote(null);
    try {
      const result = await changeOrForce(plugin.name, { enabled: !plugin.enabled }, t);
      if (!result) return;
      const parts = [t(plugin.enabled ? 'plugins.isOff' : 'plugins.isOn', { name: plugin.name })];
      if (result.alsoOff.length) parts.push(t('plugins.alsoOff', { names: result.alsoOff.join(', ') }));
      if (result.alsoOn.length) parts.push(t('plugins.alsoOn', { names: result.alsoOn.join(', ') }));
      if (result.restart) parts.push(result.restart);
      setNote(parts.join('; '));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <PageShell width="wide">
      <PageHeader title={t('plugins.title')} subtitle={catalog ? t('plugins.summary', { count: everyPlugin.length, on, off: everyPlugin.length - on }) : t('common.loading')} />
      <p className="mb-6 text-sm text-text-secondary">
        {t('plugins.intro')}{' '}
        {t('plugins.agentsUse')} <code>oracle_plugins</code> {t('common.and')} <code>oracle_plugin_set</code>.
      </p>
      <div role="tablist" aria-label={t('plugins.title')} className="mb-4 flex gap-1 border-b border-border">
        {(['installed', 'available'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => { setTab(id); setProvides(null); }}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${tab === id ? 'border-accent text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}`}
          >
            {id === 'installed' ? t('plugins.tab.installed') : t('plugins.tab.available')}
          </button>
        ))}
      </div>
      {note && <div role="status" className="mb-4 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-text-primary">{note}</div>}
      {error && <p role="alert" className="mb-4 text-sm text-red-400">{error}</p>}
      {tab === 'available' && <AvailablePlugins provides={provides} onPick={setProvides} onNote={setNote} onError={setError} />}
      {tab === 'installed' && (
        <ProvidesFilter
          values={providesValues(everyPlugin)}
          counts={Object.fromEntries(providesValues(everyPlugin).map((value) => [value, withProvides(everyPlugin, value).length]))}
          total={everyPlugin.length}
          picked={provides}
          onPick={setProvides}
        />
      )}
      {tab === 'installed' && (['core', 'standard', 'extra'] as Tier[]).map((tier) => {
        const list = all.filter((p) => p.tier === tier);
        if (!list.length) return null;
        return (
          <section key={tier} aria-labelledby={`tier-${tier}`} className="mb-8">
            <h2 id={`tier-${tier}`} className="text-sm font-semibold uppercase tracking-wide text-text-secondary">
              {tierLabel[tier]} <span className="font-normal normal-case text-text-muted">{list.length}</span>
            </h2>
            <p className="mb-2 mt-1 text-xs text-text-muted">{tierNote[tier]}</p>
            <ul className="divide-y divide-border/60 rounded-xl border border-border bg-bg-elevated/40">
              {list.map((plugin) => <PluginRow key={plugin.name} plugin={plugin} admin={admin} busy={busy === plugin.name} onToggle={() => void toggle(plugin)} />)}
            </ul>
          </section>
        );
      })}
      {tab === 'installed' && <WasmPlugins />}
    </PageShell>
  );
}
