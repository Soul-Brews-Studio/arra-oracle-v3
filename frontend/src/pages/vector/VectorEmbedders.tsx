// Embedders card: the registered embedding services, each with its last test, and a small register form.
import { useEffect, useMemo, useState } from 'react';
import { askConfirm, UI } from '@ui-oracle/shared-ui';
import { getEmbedders, registerEmbedder, testEmbedder, unregisterEmbedder } from '../../api/vector';
import { embedderSummary, embedderView, validateEmbedderForm, type EmbedderRow, type EmbedderTest } from './lib/embedders';
import { errorText } from './lib/types';
import { Card, Field, Notice, Pill, Stat } from './ui';

export function VectorEmbedders({ onChanged }: { onChanged?: () => void } = {}) {
  const [rows, setRows] = useState<EmbedderRow[]>([]);
  const [tests, setTests] = useState<Record<string, EmbedderTest>>({});
  const [name, setName] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function runTest(service: string) {
    setBusy(`test:${service}`);
    try {
      const result = await testEmbedder(service);
      setTests((cur) => ({ ...cur, [service]: result }));
    } catch (cause) {
      setTests((cur) => ({ ...cur, [service]: { reachable: false, error: errorText(cause) } }));
    } finally {
      setBusy('');
    }
  }

  async function load() {
    setError('');
    try {
      const list = await getEmbedders();
      setRows(list);
      await Promise.all(list.filter((r) => r.enabled).map((r) => runTest(r.name)));
    } catch (cause) {
      setError(errorText(cause));
    }
  }
  useEffect(() => { void load(); }, []);

  async function register() {
    const problem = validateEmbedderForm(name, endpoint);
    if (problem) { setError(problem); return; }
    setBusy('register');
    setError('');
    try {
      await registerEmbedder({ name: name.trim(), endpoint: endpoint.trim() });
      const added = name.trim();
      setName('');
      setEndpoint('');
      setRows(await getEmbedders());
      onChanged?.();
      await runTest(added);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy('');
    }
  }

  async function remove(service: string) {
    if (!(await askConfirm({ title: `Remove embedding service "${service}"?`, confirm: 'Remove', danger: true }))) return;
    setBusy(`remove:${service}`);
    setError('');
    try {
      await unregisterEmbedder(service);
      setRows(await getEmbedders());
      onChanged?.();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy('');
    }
  }

  const views = useMemo(() => rows.map((row) => embedderView(row, tests[row.name])), [rows, tests]);

  return (
    <Card label="Embedding services" title="Embedders"
      actions={<button type="button" className={UI.btn} disabled={Boolean(busy)} onClick={() => void load()}>Refresh</button>}>
      <p className="mb-3 font-mono text-xs text-text-muted">{embedderSummary(views)}</p>
      {error && <div className="mb-3"><Notice tone="err" title="Embedder request failed.">{error}</Notice></div>}
      <div className="grid gap-2">
        {views.map((v) => (
          <div key={v.name} className="rounded-lg border border-border bg-bg-secondary p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-medium text-text-primary">{v.name}</span>{' '}
                <Pill tone={v.tone}>{v.status}</Pill>
                <span className="block font-mono text-xs text-text-muted [overflow-wrap:anywhere]">{v.endpoint}</span>
              </div>
              <div className="flex gap-2">
                <button type="button" className={UI.btn} disabled={Boolean(busy)} onClick={() => void runTest(v.name)}>
                  {busy === `test:${v.name}` ? 'Testing…' : 'Test'}
                </button>
                <button type="button" className={UI.btnDanger} disabled={Boolean(busy)} onClick={() => void remove(v.name)}>
                  {busy === `remove:${v.name}` ? 'Removing…' : 'Remove'}
                </button>
              </div>
            </div>
            <dl className="mt-2 grid grid-cols-3 gap-2">
              <Stat label="Model">{v.model}</Stat>
              <Stat label="Dimension">{v.dimension}</Stat>
              <Stat label="Latency">{v.latency}</Stat>
            </dl>
            {v.detail && <p className="mt-2 text-xs text-[#ef4444] [overflow-wrap:anywhere]">{v.detail}</p>}
          </div>
        ))}
        {!views.length && <p className="text-sm text-text-muted">No embedding services registered. A collection can choose one with its <code>embedder.service</code> setting.</p>}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Field label="Name"><input className={UI.input} placeholder="embed-ane" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Endpoint"><input className={UI.input} placeholder="http://127.0.0.1:11445" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} /></Field>
      </div>
      <button type="button" className={`${UI.btnPrimary} mt-3`} disabled={!name.trim() || !endpoint.trim() || Boolean(busy)} onClick={() => void register()}>
        {busy === 'register' ? 'Registering…' : 'Register'}
      </button>
    </Card>
  );
}
