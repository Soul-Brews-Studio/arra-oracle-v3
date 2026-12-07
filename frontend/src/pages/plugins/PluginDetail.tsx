import { Fragment, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState, PageHeader, PageShell, askConfirm } from '@ui-oracle/shared-ui';
import { changePlugin, TIER_CHIP, useCatalog, type CatalogPlugin, type ConfigField } from '../../plugins/catalog';

/**
 * One plugin (/plugins/:name): what it is, on or off and why, what it needs and what extends it, its tabs and pages,
 * and its settings as a form (docs/design/everything-is-a-plugin.md, "Settings, no code"). The same changes go
 * through the MCP tool oracle_plugin_set.
 */
const INPUT = 'w-full rounded-md border border-border bg-bg-card px-2 py-1.5 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-accent';
const CHIP = 'rounded border px-1.5 py-0.5 text-[11px] leading-4';

function Field({ name, field, value, onChange }: { name: string; field: ConfigField; value: unknown; onChange: (v: unknown) => void }) {
  const id = `setting-${name}`;
  const range = field.minimum !== undefined || field.maximum !== undefined ? ` (${field.minimum ?? '…'} to ${field.maximum ?? '…'})` : '';
  return (
    <div className="grid gap-1 sm:grid-cols-[180px_1fr] sm:items-center">
      <label htmlFor={id} className="font-mono text-sm text-text-primary">{name}</label>
      <div>
        {field.enum ? (
          <select id={id} value={String(value)} onChange={(e) => onChange(field.enum!.find((o) => String(o) === e.target.value))} className={INPUT}>
            {field.enum.map((option) => <option key={String(option)} value={String(option)}>{String(option)}</option>)}
          </select>
        ) : field.type === 'boolean' ? (
          <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent)]" />
        ) : (
          <input id={id} type={field.type === 'number' ? 'number' : 'text'} value={value === undefined || value === null ? '' : String(value)}
            step="any" min={field.minimum} max={field.maximum}
            onChange={(e) => onChange(field.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)} className={INPUT} />
        )}
        <p className="mt-0.5 text-xs text-text-muted">{field.description ?? ''}{range}{field.default !== undefined ? `, default ${JSON.stringify(field.default)}` : ''}</p>
      </div>
    </div>
  );
}

function Facts({ plugin }: { plugin: CatalogPlugin }) {
  const rows: Array<[string, string]> = [
    ['source', plugin.source === 'builtin' ? 'the Studio build' : plugin.source === 'installed' ? `installed${plugin.version ? `, ${plugin.version}` : ''}` : 'the Studio build + an installed plugin.json'],
    ['needs', plugin.depends?.join(', ') || '-'],
    ['extends', plugin.extends ?? '-'],
    ['extended by', plugin.children.join(', ') || '-'],
    ['tabs', (plugin.menu ?? []).map((m) => `${m.label} ${m.path}${m.hidden ? ' (unticked)' : ''}`).join(', ') || '-'],
    ['pages', (plugin.pages ?? []).map((p) => `${p.path}${p.mjs ? ` (${p.mjs})` : ''}`).join(', ') || '-'],
    ['server', [...(plugin.extensions ?? []).map((e) => `extension ${e}`), ...plugin.surfaces].join(', ') || '-'],
    ['API', plugin.api?.join(', ') || '-'],
    ['hook points', plugin.hooks?.join(', ') || '-'],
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

export function PluginDetail() {
  const { name = '' } = useParams();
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

  if (!catalog) return <PageShell width="form"><PageHeader title={name} subtitle="Loading…" /></PageShell>;
  if (!plugin) {
    return (
      <PageShell width="form">
        <PageHeader title={name} subtitle="No such plugin" />
        <EmptyState title={`No plugin is called ${name}`}><Link to="/plugins" className="text-accent">All plugins</Link></EmptyState>
      </PageShell>
    );
  }

  async function run(change: Parameters<typeof changePlugin>[1], done: string) {
    setBusy(true); setError(null); setNote(null);
    try {
      const result = await changePlugin(name, change);
      setNote([done, result.alsoOff.length ? `also off: ${result.alsoOff.join(', ')}` : '', result.restart ?? ''].filter(Boolean).join('; '));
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
        <span className={`${CHIP} ${plugin.enabled ? 'border-accent/50 text-accent' : 'border-amber-400/50 text-amber-300'}`}>{plugin.enabled ? 'on' : 'off'}</span>
        {plugin.why && <span className="text-xs text-text-secondary">{plugin.why}</span>}
        {plugin.pending && <span className={`${CHIP} border-amber-400/40 text-amber-300`}>{plugin.pending}</span>}
        <span className="grow" />
        {!plugin.required && (
          <button type="button" disabled={busy} onClick={() => void run({ enabled: !plugin.enabled }, `${plugin.name} is ${plugin.enabled ? 'off' : 'on'}`)}
            className="rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-sm text-accent hover:bg-accent/25 disabled:opacity-40">
            {plugin.enabled ? 'Turn off' : 'Turn on'}
          </button>
        )}
      </div>
      {note && <p role="status" className="mb-4 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-text-primary">{note}</p>}
      {error && <p role="alert" className="mb-4 text-sm text-red-400">{error}</p>}
      <Facts plugin={plugin} />
      <section aria-labelledby="settings-title">
        <h2 id="settings-title" className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-secondary">Settings</h2>
        {fields.length === 0 ? <p className="text-sm text-text-muted">This plugin has no settings.</p> : (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run({ config: changed }, 'Settings saved'); }}>
            {fields.map(([key, field]) => <Field key={key} name={key} field={field} value={draft[key]} onChange={(v) => setDraft((d) => ({ ...d, [key]: v }))} />)}
            <div className="flex gap-2 pt-2">
              <button type="submit" disabled={busy || !Object.keys(changed).length} className="rounded-lg border border-accent/40 bg-accent/20 px-3 py-1.5 text-sm font-medium text-accent hover:bg-accent/30 disabled:opacity-40">Save settings</button>
              <button type="button" disabled={busy}
                onClick={async () => { if (await askConfirm({ title: `Back to the defaults for ${plugin.name}? (switch and settings)`, confirm: 'Reset' })) void run({ reset: true }, 'Back to the defaults'); }}
                className="rounded-lg border border-border px-3 py-1.5 text-sm text-text-secondary hover:text-text-primary disabled:opacity-40">Reset to defaults</button>
            </div>
          </form>
        )}
      </section>
    </PageShell>
  );
}
