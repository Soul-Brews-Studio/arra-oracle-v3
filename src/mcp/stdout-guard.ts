/**
 * stdout of an MCP stdio server is reserved for JSON-RPC frames. A stray
 * console.log line (e.g. "[sqlite-vec] Connected" at boot) makes the client
 * fail to parse the stream and drop with CONNECTION_CLOSED.
 *
 * Ported from 4e7bda5f by mdes-innova (PR #2929), narrowed to the stdio
 * entry (main()) instead of rewriting console.log at module load for every importer.
 */
export function routeConsoleLogToStderr(target: Pick<Console, 'error'> = console): () => void {
  const original = console.log;
  console.log = (...args: unknown[]) => { target.error(...args); };
  return () => { console.log = original; };
}
