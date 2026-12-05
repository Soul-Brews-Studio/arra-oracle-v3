// Embedding providers (detect + probe) and the vector service registry (register/test/remove).
import { useEffect, useState } from 'react';
import { askConfirm } from '@ui-oracle/shared-ui';
import {
  getProviders, getServices, registerService, testProvider, testService, unregisterService,
} from '../../api/vector';
import { errorText, type VectorProvider, type VectorService } from './lib/types';
import { Card, dangerBtn, Field, ghostBtn, inputCls, Notice, Pill, primaryBtn } from './ui';

function providerDetail(p: VectorProvider): string {
  const models = p.models?.slice(0, 3).join(', ') || 'no models reported';
  return `${p.status ?? (p.available ? 'available' : 'unavailable')} · ${models}`;
}

export function VectorProviders() {
  const [providers, setProviders] = useState<VectorProvider[]>([]);
  const [services, setServices] = useState<VectorService[]>([]);
  const [selected, setSelected] = useState('ollama');
  const [name, setName] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const [p, s] = await Promise.all([getProviders(), getServices()]);
      setProviders(p);
      setServices(s);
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

  async function remove(svc: string) {
    if (!(await askConfirm({ title: `Unregister vector service "${svc}"?`, confirm: 'Remove', danger: true }))) return;
    void act(`remove:${svc}`, () => unregisterService(svc), () => `Removed ${svc} service.`);
  }

  const available = providers.filter((p) => p.available).length;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card label="Embedding" title="Providers"
        actions={<button type="button" className={ghostBtn} onClick={() => void load()}>Refresh</button>}>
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
        <button type="button" className={`${primaryBtn} mt-3`} disabled={!selected || Boolean(busy)}
          onClick={() => void act(`provider:${selected}`, () => testProvider(selected),
            (r) => (r.success ? `${r.provider} probe passed (${r.dimensions ?? 'unknown'} dims).` : `${r.provider} probe failed${r.error ? `: ${r.error}` : ''}.`))}>
          {busy.startsWith('provider:') ? 'Testing…' : `Test ${selected}`}
        </button>
      </Card>
      <Card label="Storage services" title="Service registry">
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Name"><input className={inputCls} placeholder="turbovec" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Endpoint"><input className={inputCls} placeholder="http://127.0.0.1:8787" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} /></Field>
        </div>
        <button type="button" className={`${primaryBtn} mt-3`} disabled={!name.trim() || !endpoint.trim() || Boolean(busy)}
          onClick={() => void act('register', () => registerService({ name: name.trim(), type: 'proxy', endpoint: endpoint.trim() }),
            () => `Registered ${name.trim()} service.`)}>
          {busy === 'register' ? 'Registering…' : 'Register proxy service'}
        </button>
        <div className="mt-4 grid gap-2">
          {services.map((s) => (
            <div key={s.name} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg-secondary p-3 text-sm">
              <div className="min-w-0">
                <span className="font-medium text-text-primary">{s.name}</span>
                <span className="block text-xs text-text-muted [overflow-wrap:anywhere]">{s.type} · {s.endpoint ?? 'builtin'} · {s.health?.status ?? 'unknown'}</span>
              </div>
              <div className="flex gap-2">
                <button type="button" className={ghostBtn} disabled={Boolean(busy)}
                  onClick={() => void act(`service:${s.name}`, () => testService(s.name), (r) => `${s.name} service health: ${r.status}.`)}>
                  {busy === `service:${s.name}` ? 'Testing…' : 'Test'}
                </button>
                {s.type !== 'builtin' && (
                  <button type="button" className={dangerBtn} disabled={Boolean(busy)} onClick={() => void remove(s.name)}>
                    {busy === `remove:${s.name}` ? 'Removing…' : 'Remove'}
                  </button>
                )}
              </div>
            </div>
          ))}
          {!services.length && <p className="text-sm text-text-muted">No vector services registered.</p>}
        </div>
      </Card>
      {(message || error) && (
        <div className="lg:col-span-2">
          {error ? <Notice tone="err" title="Provider/service request failed.">{error}</Notice> : <Notice tone="ok">{message}</Notice>}
        </div>
      )}
    </div>
  );
}
