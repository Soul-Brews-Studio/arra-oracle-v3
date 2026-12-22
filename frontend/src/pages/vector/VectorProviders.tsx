// Embedding providers (detect + probe).
import { useEffect, useState } from 'react';
import { UI } from '@ui-oracle/shared-ui';
import { getProviders, testProvider } from '../../api/vector';
import { errorText, type VectorProvider } from './lib/types';
import { Card, Field, Notice, Pill } from './ui';

function providerDetail(p: VectorProvider): string {
  const models = p.models?.slice(0, 3).join(', ') || 'no models reported';
  return `${p.status ?? (p.available ? 'available' : 'unavailable')} · ${models}`;
}

export function VectorProviders() {
  const [providers, setProviders] = useState<VectorProvider[]>([]);
  const [selected, setSelected] = useState('ollama');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const p = await getProviders();
      setProviders(p);
      setSelected((cur) => (p.some((x) => x.type === cur) ? cur : p[0]?.type ?? cur));
    } catch (cause) {
      setError(errorText(cause));
    }
  }
  useEffect(() => { void load(); }, []);

  async function act<T>(label: string, action: () => Promise<T>, summarize: (r: T) => string) {
    setBusy(label);
    setMessage('');
    setError('');
    try {
      setMessage(summarize(await action()));
      await load();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy('');
    }
  }

  const available = providers.filter((p) => p.available).length;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card label="Embedding" title="Providers"
        actions={<button type="button" className={UI.btn} onClick={() => void load()}>Refresh</button>}>
        <p className="mb-3 font-mono text-xs text-text-muted">{available}/{providers.length} providers available</p>
        <div className="grid gap-2" role="radiogroup" aria-label="Embedding provider">
          {providers.map((p) => (
            <label key={p.type} className="flex items-start gap-3 rounded-lg border border-border bg-bg-secondary p-3 text-sm">
              <input type="radio" checked={selected === p.type} onChange={() => setSelected(p.type)} />
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-medium text-text-primary">{p.type}
                  <Pill tone={p.available ? 'ok' : 'err'}>{p.available ? 'up' : 'down'}</Pill></span>
                <span className="text-xs text-text-muted [overflow-wrap:anywhere]">{providerDetail(p)}</span>
              </span>
            </label>
          ))}
          {!providers.length && <p className="text-sm text-text-muted">Provider detection has not returned results yet.</p>}
        </div>
        <button type="button" className={`${UI.btnPrimary} mt-3`} disabled={!selected || Boolean(busy)}
          onClick={() => void act(`provider:${selected}`, () => testProvider(selected),
            (r) => (r.success ? `${r.provider} probe passed (${r.dimensions ?? 'unknown'} dims).` : `${r.provider} probe failed${r.error ? `: ${r.error}` : ''}.`))}>
          {busy.startsWith('provider:') ? 'Testing…' : `Test ${selected}`}
        </button>
      </Card>
      {(message || error) && (
        <div className="lg:col-span-2">
          {error ? <Notice tone="err" title="Provider request failed.">{error}</Notice> : <Notice tone="ok">{message}</Notice>}
        </div>
      )}
    </div>
  );
}
