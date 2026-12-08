import { useCallback, useEffect, useState } from 'react';
import { getToolConfig, saveEnabledTools } from '../../api/ops';
import { errorText } from '../status/envelope';
import type { ToolConfig } from './toolsConfigModel';

/**
 * Which MCP tools this oracle serves (GET/PUT /api/v1/settings/tools), for the MCP tools page. It was its own page,
 * Tools config, until 2026-12-07 (Nat: "the menu mcp tools and tools config ... can merge"): the same tools twice,
 * one page to read them and one to switch them.
 */
export function useToolConfig(load = true) {
  const [config, setConfig] = useState<ToolConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      setConfig(await getToolConfig());
    } catch (cause) {
      setError(errorText(cause));
    }
  }, []);

  useEffect(() => { if (load) void refresh(); }, [load, refresh]);

  const submit = useCallback(async (enabled: string[]) => {
    setError('');
    setSaved('');
    setBusy(true);
    try {
      const next = await saveEnabledTools(enabled);
      setConfig(next);
      setSaved(`Saved: ${next.enabled_tools.length} tools served. No restart needed, the config file is watched.`);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  return { config, busy, error, saved, refresh, submit };
}
