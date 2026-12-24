import { Fragment, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { EmptyState, PageHeader, PageShell, UI, askConfirm, useT } from '@ui-oracle/shared-ui';
import { useIsAdmin } from '../../hooks/useIsAdmin';
import { PluginNeeds } from './PluginNeeds';
import { PluginMcpTools } from './PluginMcpTools';
import { settingHint } from './setting-hint';
import { TIER_CHIP, useCatalog, type CatalogPlugin, type ConfigField, type PluginChange } from '../../plugins/catalog';
import { changeOrForce } from '../../plugins/needed';

/**
 * One plugin (/plugins/:name): what it is, on or off and why, what extends it, its tabs and pages, what it needs and
 * who needs it (PluginNeeds), and its settings as a form (docs/design/everything-is-a-plugin.md, "Settings, no code").
 * The same changes go through the MCP tool oracle_plugin_set. Turning off a plugin that others need asks first
 * (plugins/needed.ts).
 */
const CHIP = 'rounded border px-1.5 py-0.5 text-[11px] leading-4';

function Field({ name, field, value, onChange }: { name: string; field: ConfigField; value: unknown; onChange: (v: unknown) => void }) {
  const t = useT();
  const id = `setting-${name}`;
  const range = field.minimum !== undefined || field.maximum !== undefined ? t('plugin.range', { min: field.minimum ?? '…', max: field.maximum ?? '…' }) : '';
  return (
    <div className="grid gap-1 sm:grid-cols-[180px_1fr] sm:items-center">
      <label htmlFor={id} className="font-mono text-sm text-text-primary">{name}</label>
      <div>
        {field.enum ? (
          <select id={id} value={String(value)} onChange={(e) => onChange(field.enum!.find((o) => String(o) === e.target.value))} className={`${UI.select} w-full`}>
            {field.enum.map((option) => <option key={String(option)} value={String(option)}>{String(option)}</option>)}
          </select>
        ) : field.type === 'boolean' ? (
          <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} className={UI.toggle} />
        ) : (
          <input id={id} type={field.type === 'number' ? 'number' : 'text'} value={value === undefined || value === null ? '' : String(value)}
            step="any" min={field.minimum} max={field.maximum}
            onChange={(e) => onChange(field.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)} className={UI.input} />
        )}
        <p className="mt-0.5 text-xs text-text-muted">{settingHint(field.description, range, field.default !== undefined ? t('plugin.default', { value: JSON.stringify(field.default) }) : '')}</p>
      </div>
    </div>
  );
}

function Facts({ plugin }: { plugin: CatalogPlugin }) {
  const t = useT();
  const rows: Array<[string, string]> = [
    [t('plugin.fact.source'), plugin.source === 'builtin' ? t('plugin.source.builtin') : plugin.source === 'installed' ? t('plugin.source.installed') + (plugin.version ? `, ${plugin.version}` : '') : t('plugin.source.both')],
    [t('plugin.fact.extends'), plugin.extends ?? '-'],
    [t('plugin.fact.extendedBy'), plugin.children.join(', ') || '-'],
    [t('plugin.fact.tabs'), (plugin.menu ?? []).map((m) => `${m.label} ${m.path}${m.hidden ? t('plugin.unticked') : ''}`).join(', ') || '-'],
    [t('plugin.fact.pages'), (plugin.pages ?? []).map((p) => `${p.path}${p.mjs ? ` (${p.mjs})` : ''}`).join(', ') || '-'],
    [t('plugin.fact.server'), [...(plugin.extensions ?? []).map((e) => t('plugin.extension', { name: e })), ...plugin.surfaces].join(', ') || '-'],
    ['API', plugin.api?.join(', ') || '-'],
    [t('plugin.fact.apiRoutes'), (plugin.apiRoutes ?? []).map((r) => `${r.methods?.length ? r.methods.join('|') : 'ALL'} ${r.path}`).join(', ') || '-'],
    [t('plugin.fact.hooks'), plugin.hooks?.join(', ') || '-'],
  ];
  return (
    <dl className="mb-8 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[140px_1fr]">
      {rows.map(([k, v]) => (
        <Fragment key={k}>
          <dt className="text-text-muted">{k}</dt>
          <dd className="break-words font-mono text-xs leading-5 text-text-secondary">{v}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** Old links (and published plugins' docs) say /plugins/available: that is the Available tab, not a plugin. */
export function PluginDetail() {
  const { name = '' } = useParams();
  return name === 'available' ? <Navigate to="/plugins?tab=available" replace /> : <PluginSettings name={name} />;
}

export function PluginSettings({ name, admin: given }: { name: string; admin?: boolean }) {
  const t = useT();
  const asked = useIsAdmin();
  const admin = given ?? asked; // every write here is store-wide (#3388)
  const catalog = useCatalog();
  const plugin = catalog?.get(name);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const configKey = JSON.stringify(plugin?.config ?? {});
  useEffect(() => {
    setDraft(Object.fromEntries(Object.entries(plugin?.config ?? {}).map(([k, f]) => [k, f.value])));
  }, [configKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!catalog) return <PageShell width="form"><PageHeader title={name} subtitle={t('common.loading')} /></PageShell>;
  if (!plugin) {
    return (
      <PageShell width="form">
        <PageHeader title={name} subtitle={t('plugin.none')} />
        <EmptyState title={t('plugin.noneNamed', { name })}><Link to="/plugins" className="text-accent">{t('plugin.all')}</Link></EmptyState>
      </PageShell>
    );
  }

  async function run(change: PluginChange, done: string) {
    setBusy(true); setError(null); setNote(null);
    try {
      const result = await changeOrForce(name, change, t);
      if (result) setNote([done, result.alsoOff.length ? t('plugins.alsoOff', { names: result.alsoOff.join(', ') }) : '', result.restart ?? ''].filter(Boolean).join('; '));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const fields = Object.entries(plugin.config);
  const changed = Object.fromEntries(fields.filter(([k, f]) => JSON.stringify(draft[k]) !== JSON.stringify(f.value)).map(([k]) => [k, draft[k] ?? null]));

  return (
    <PageShell width="form">
      <PageHeader title={plugin.name} subtitle={plugin.what} />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <span className={`${CHIP} ${TIER_CHIP[plugin.tier]}`}>{plugin.tier}</span>
        <span className={`${CHIP} ${plugin.enabled ? 'border-accent/50 text-accent' : 'border-amber-400/50 text-amber-300'}`}>{plugin.enabled ? t('common.on') : t('common.off')}</span>
        {plugin.why && <span className="text-xs text-text-secondary">{plugin.why}</span>}
        {plugin.pending && <span className={`${CHIP} border-amber-400/40 text-amber-300`}>{plugin.pending}</span>}
        <span className="grow" />
        {!plugin.required && admin && (
          <button type="button" disabled={busy} onClick={() => void run({ enabled: !plugin.enabled }, t(plugin.enabled ? 'plugins.isOff' : 'plugins.isOn', { name: plugin.name }))}
            className={UI.btn}>
            {plugin.enabled ? t('plugin.turnOff') : t('plugin.turnOn')}
          </button>
        )}
      </div>
      {note && <p role="status" className="mb-4 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-text-primary">{note}</p>}
      {error && <p role="alert" className="mb-4 text-sm text-red-400">{error}</p>}
      <Facts plugin={plugin} />
      <PluginMcpTools plugin={plugin} />
      <PluginNeeds plugin={plugin} catalog={catalog} />
      <section aria-labelledby="settings-title">
        <h2 id="settings-title" className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-secondary">{t('plugin.settings')}</h2>
        {fields.length === 0 ? <p className="text-sm text-text-muted">{t('plugin.noSettings')}</p> : (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run({ config: changed }, t('plugin.saved')); }}>
            {fields.map(([key, field]) => <Field key={key} name={key} field={field} value={draft[key]} onChange={(v) => setDraft((d) => ({ ...d, [key]: v }))} />)}
            {admin && <div className="flex gap-2 pt-2">
              <button type="submit" disabled={busy || !Object.keys(changed).length} className={UI.btnPrimary}>{t('plugin.save')}</button>
              <button type="button" disabled={busy}
                onClick={async () => { if (await askConfirm({ title: t('plugin.resetTitle', { name: plugin.name }), confirm: t('plugin.reset') })) void run({ reset: true }, t('plugin.resetDone')); }}
                className={UI.btn}>{t('plugin.resetButton')}</button>
            </div>}
          </form>
        )}
      </section>
    </PageShell>
  );
}
