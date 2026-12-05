import { useCallback, useEffect, useState } from 'react';
import { fetchMcpTools } from '../../api/mcp';
import type { McpTool, McpToolsResponse } from './toolView';

export type LoadState = 'loading' | 'ready' | 'error';
export type ToolFetcher = () => Promise<McpToolsResponse>;

/** Load the MCP tool list once; `reload()` refetches. `initialTools` skips the fetch (tests, SSR). */
export function useMcpTools(fetcher: ToolFetcher = fetchMcpTools, initialTools?: McpTool[]) {
  const [tools, setTools] = useState<McpTool[]>(initialTools ?? []);
  const [state, setState] = useState<LoadState>(initialTools ? 'ready' : 'loading');
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const res = await fetcher();
      setTools(res.tools);
      setState('ready');
    } catch (err) {
      setTools([]);
      setError(err instanceof Error ? err.message : String(err));
      setState('error');
    }
  }, [fetcher]);

  useEffect(() => {
    if (!initialTools) void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { tools, state, error, reload };
}
