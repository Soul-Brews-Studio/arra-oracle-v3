// Storage backend viewer: active backend, paths, migration state, embedder collections, and the vector
// settings that used to be /vector/settings (moved here 2026-12-05; that URL now redirects to this page).
import { useEffect, useMemo, useState } from 'react';
import { PageHeader, PageShell } from '@ui-oracle/shared-ui';
import { getSettingsSystem, type SettingsSystemResponse } from '../../api/storage';
import { embedderLine, storageSummaryRows } from './lib/storage';
import { Card, ghostBtn, Loading, Notice, Pill } from '../vector/ui';
import { VectorSettings } from '../vector/VectorSettings';

export function Storage() {
  const [settings, setSettings] = useState<SettingsSystemResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setSettings(await getSettingsSystem());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, []);

  const rows = useMemo(() => (settings ? storageSummaryRows(settings) : []), [settings]);

  return (
    <PageShell width="wide">
      <PageHeader
        title="Storage"
        subtitle="Active backend, resolved paths and migration readiness."
        actions={<button type="button" className={ghostBtn} onClick={() => void load()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>}
      />
      {error && <div className="mb-4"><Notice tone="err" title="Could not load storage backend.">{error}</Notice></div>}
      {loading && !settings ? <Loading>Loading storage backend…</Loading> : settings && (
        <div className="flex flex-col gap-4">
          <section aria-label="Storage backend details" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((row) => (
              <article key={row.label} className="min-w-0 bg-bg-card border border-border rounded-xl p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-text-muted">{row.label}</div>
                <p className="mt-1.5 font-mono text-sm text-accent break-all">{row.value}</p>
                <p className="mt-1.5 text-[13px] leading-5 text-text-secondary">{row.detail}</p>
              </article>
            ))}
          </section>
          <Card label="Embedder" title={embedderLine(settings)}>
            {settings.embedder?.collections?.length ? (
              <div className="grid gap-2">
                {settings.embedder.collections.map((c) => (
                  <div key={c.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-bg-secondary px-3 py-2 text-sm">
                    <span className="font-mono text-accent">{c.key}</span>
                    <span className="text-text-secondary [overflow-wrap:anywhere]">{c.collection}</span>
                    <span className="text-xs text-text-muted">{c.provider ?? 'none'} · {c.model} · {c.adapter ?? 'default'}</span>
                    {c.primary && <Pill tone="accent">primary</Pill>}
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-text-muted">No embedding collections configured.</p>}
          </Card>
        </div>
      )}
      <section aria-label="Vector settings" className="mt-8 flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-text-primary">Vector search</h2>
        <VectorSettings />
      </section>
    </PageShell>
  );
}
