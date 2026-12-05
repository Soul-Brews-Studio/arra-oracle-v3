// Load /api/v1/vector/config once and expose a guarded "run a mutation, reload, refresh" helper.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { getVectorConfig, reloadVectorConfig } from '../../api/vector';
import { parseVectorConfig, toRows, type VectorConfig } from './lib/config';
import { errorText } from './lib/types';

export function useVectorConfig() {
  const [config, setConfig] = useState<VectorConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setConfig(parseVectorConfig(await getVectorConfig()));
      setError('');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  /** Run `action`, hot-reload the backend config cache unless told not to, then re-read config. */
  const run = useCallback(async (label: string, action: () => Promise<unknown>, done: string, reload = true) => {
    setBusy(label);
    setError('');
    setMessage('');
    try {
      await action();
      if (reload) await reloadVectorConfig();
      await load();
      setMessage(done);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy('');
    }
  }, [load]);

  const rows = useMemo(() => (config ? toRows(config) : []), [config]);
  return { config, rows, loading, busy, error, message, setMessage, load, run };
}

export type VectorConfigApi = ReturnType<typeof useVectorConfig>;
