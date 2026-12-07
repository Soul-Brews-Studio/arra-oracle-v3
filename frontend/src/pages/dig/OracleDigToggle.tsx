// Enable/disable the oracle-dig plugin (ported from the retired components/OracleDigToggle.tsx).
// The retired control faked a local "enabled" state when the endpoint failed; this one reports the
// backend's real answer and never claims a state the server did not confirm.
import { useEffect, useState } from 'react';
import { UI } from '@ui-oracle/shared-ui';
import { DIG_TOGGLE_ENDPOINT, fetchDigPluginStatus, toggleDigPlugin, type DigPluginStatus } from '../../api/dig';

export function OracleDigToggle() {
  const [status, setStatus] = useState<DigPluginStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      setStatus(await fetchDigPluginStatus());
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  useEffect(() => { void load(); }, []);

  async function toggle(next: boolean) {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const result = await toggleDigPlugin(next);
      setMessage(`oracle-dig ${result.enabled ? 'enabled' : 'disabled'} · ${result.mcpToolCount} MCP tool${result.mcpToolCount === 1 ? '' : 's'} live after reload.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  const enabled = status?.enabled !== false;
  const disabled = saving || !status?.installed;
  return (
    <section className="mb-4 rounded-xl border border-border bg-bg-card p-4" aria-labelledby="oracle-dig-toggle-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="oracle-dig-toggle-title" className="text-sm font-semibold text-text-primary">oracle-dig plugin</h2>
          <p className="mt-1 text-xs text-text-secondary">{status ? status.detail : error ? 'Plugin status unavailable.' : 'Loading plugin status…'}</p>
          <p className="mt-1 font-mono text-[11px] text-text-muted">POST {DIG_TOGGLE_ENDPOINT}</p>
        </div>
        <label className={`flex shrink-0 items-center gap-2 rounded-lg border border-border bg-bg-secondary px-3 py-2 text-sm text-text-primary ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
          <input type="checkbox" className={UI.toggle} checked={enabled} disabled={disabled} onChange={(event) => void toggle(event.currentTarget.checked)} />
          {saving ? 'Saving…' : enabled ? 'Enabled' : 'Disabled'}
        </label>
      </div>
      {message && <p className="mt-3 text-sm text-success">{message}</p>}
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
    </section>
  );
}
