/**
 * Whether this MCP call may write. A tool marked readOnly can still write on request (oracle_search trace: true), so
 * the gate for whole tools (src/mcp/server.ts, src/mcp/member-policy.ts) is not enough: such a tool asks here.
 * False under ORACLE_READ_ONLY (the server's read-only mode) and for a member token with scope 'read'.
 * Outside an MCP call (HTTP routes, tests that call a handler) nothing has said no, so it is true.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { memberOf } from './member-policy.ts';

type Extra = Parameters<typeof memberOf>[0];
const store = new AsyncLocalStorage<boolean>();

/** May this caller write: not a read-only server, and not a member token with read scope. */
export function mayWrite(readOnlyServer: boolean, extra: Extra): boolean {
  const member = memberOf(extra);
  return !readOnlyServer && (!member || member.scope === 'write');
}

export function withWriteAccess<T>(allowed: boolean, fn: () => T): T {
  return store.run(allowed, fn);
}

export const callerMayWrite = (): boolean => store.getStore() ?? true;

export const READ_ONLY_TRACE_ERROR = 'trace: true writes a trace, and this caller is read-only (read-only server or a read-scope token). Nothing was saved.';
