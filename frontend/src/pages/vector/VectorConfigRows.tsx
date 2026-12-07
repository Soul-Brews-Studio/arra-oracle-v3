// Per-collection config editor: model/provider/adapter/service/endpoint/enabled, save, test, set primary.
import { useState } from 'react';
import { testVectorCollection, updateVectorCollection } from '../../api/vector';
import {
  ADAPTER_OPTIONS, draftFrom, isDirty, rowStatus, VECTOR_PROVIDERS, type VectorConfigDraft, type VectorConfigRow,
} from './lib/config';
import type { VectorConfigApi } from './useVectorConfig';
import { UI } from '@ui-oracle/shared-ui';
import { Card, Field, Pill, type Tone } from './ui';

function statusTone(status: string): Tone {
  if (status === 'ok') return 'ok';
  if (status === 'disabled') return 'warn';
  return 'err';
}

export function VectorConfigRows({ cfg }: { cfg: VectorConfigApi }) {
  const [drafts, setDrafts] = useState<Record<string, VectorConfigDraft>>({});
  const draftOf = (row: VectorConfigRow) => drafts[row.key] ?? draftFrom(row);
  const edit = (row: VectorConfigRow, patch: Partial<VectorConfigDraft>) =>
    setDrafts((cur) => ({ ...cur, [row.key]: { ...draftOf(row), ...patch } }));
  const clear = (key: string) => setDrafts((cur) => {
    const next = { ...cur };
    delete next[key];
    return next;
  });

  async function save(row: VectorConfigRow) {
    const d = draftOf(row);
    await cfg.run(`save:${row.key}`, () => updateVectorCollection(row.key, { ...d }),
      `Saved ${row.key}: ${d.enabled ? `${d.adapter} · ${d.provider} · ${d.model}` : 'disabled'}.`);
    clear(row.key);
  }
  function test(row: VectorConfigRow) {
    let summary = '';
    void cfg.run(`test:${row.key}`, async () => {
      const res = await testVectorCollection(row.key);
      summary = `${row.key} ${res.success ? 'ok' : res.status ?? 'failed'} · ${res.count ?? 0} docs${res.error ? ` · ${res.error}` : ''}`;
    }, '', false).then(() => { if (summary) cfg.setMessage(summary); });
  }
  function setPrimary(row: VectorConfigRow) {
    void cfg.run(`primary:${row.key}`, () => updateVectorCollection(row.key, { primary: true }),
      `Set ${row.key} as primary vector collection.`);
  }

  return (
    <Card label="Collections" title="Collection settings"
      actions={<span className="font-mono text-xs text-text-muted">{cfg.rows.length} configured</span>}>
      {cfg.rows.length === 0 && <p className="text-sm text-text-muted">No vector collections configured.</p>}
      <div className="grid gap-3">
        {cfg.rows.map((row) => {
          const d = draftOf(row);
          const status = rowStatus(row);
          const busy = Boolean(cfg.busy);
          return (
            <article key={row.key} className="rounded-lg border border-border bg-bg-secondary p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm text-accent">{row.key}</span>
                <Pill tone={statusTone(status)}>{status}</Pill>
                {row.primary && <Pill tone="accent">primary</Pill>}
                <span className="text-xs text-text-muted [overflow-wrap:anywhere]">{row.collection} · {row.count ?? 0} docs</span>
              </div>
              {row.health?.error && <p className="mt-1 text-xs text-[#ef4444]">{row.health.error}</p>}
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                <Field label="Model">
                  <input className={UI.input} value={d.model} onChange={(e) => edit(row, { model: e.target.value })} />
                </Field>
                <Field label="Provider">
                  <select className={`${UI.select} w-full`} value={d.provider} onChange={(e) => edit(row, { provider: e.target.value })}>
                    {[...new Set([d.provider, ...VECTOR_PROVIDERS])].map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </Field>
                <Field label="Adapter">
                  <select className={`${UI.select} w-full`} value={d.adapter}
                    onChange={(e) => edit(row, { adapter: ADAPTER_OPTIONS.find((a) => a === e.target.value) ?? d.adapter })}>
                    {ADAPTER_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </Field>
                <Field label="Service">
                  <input className={UI.input} placeholder="registry key" value={d.service} onChange={(e) => edit(row, { service: e.target.value })} />
                </Field>
                <Field label="Endpoint">
                  <input className={UI.input} placeholder="http://127.0.0.1:6333" value={d.endpoint} onChange={(e) => edit(row, { endpoint: e.target.value })} />
                </Field>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="mr-2 flex items-center gap-2 text-sm text-text-primary">
                  <input type="checkbox" className={UI.checkbox} checked={d.enabled} onChange={(e) => edit(row, { enabled: e.target.checked })} />
                  Enabled
                </label>
                <button type="button" className={UI.btnPrimary} disabled={!isDirty(row, d) || busy} onClick={() => void save(row)}>
                  {cfg.busy === `save:${row.key}` ? 'Saving…' : 'Save'}
                </button>
                <button type="button" className={UI.btn} disabled={busy} onClick={() => test(row)}>
                  {cfg.busy === `test:${row.key}` ? 'Testing…' : 'Test'}
                </button>
                <button type="button" className={UI.btn} disabled={row.primary || busy} onClick={() => setPrimary(row)}>
                  {cfg.busy === `primary:${row.key}` ? 'Setting…' : 'Set primary'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </Card>
  );
}
