/**
 * `host.traces` (SDK 0.3.0, #3374): a plugin's external sessions as session traces in the ACTIVE space, owned by
 * `plugin:<name>` (`trace_log.created_by`). The tenant is never an argument. Every call refuses an all-spaces request
 * (the fetch gate never lets a plugin route run all-spaces; this is defence in depth). `adopt` moves unowned default
 * session traces into the active space and only into a non-default space that has its OWN token (a `*` entry does not count).
 */
import type { HostTraces } from './types.ts';

export type TracesNeeds = { put: boolean; list: boolean; adopt: boolean };

export function createHostTraces(allowed: TracesNeeds, plugin: string): HostTraces {
  const owner = `plugin:${plugin}`;
  const tenant = () => import('@/middleware/tenant.ts');
  const oneSpace = async (call: string) => {
    const t = await tenant();
    if (t.allSpacesActive()) throw new Error(`host.traces.${call} is refused under an all-spaces request: name one space`);
    return t;
  };
  const traces: HostTraces = {};
  if (allowed.put) {
    traces.put = async (items) => {
      const t = await oneSpace('put');
      (await import('@/middleware/space-create-context.ts')).assertSpaceTakesWrite('host.traces.put'); // a new space is made by an admin (#3388)
      const [{ checkSessionTraces }, { putSessionTraces }] = await Promise.all([import('@/trace/session-check.ts'), import('@/trace/session-put.ts')]);
      checkSessionTraces(items, 'put');
      return putSessionTraces(owner, t.tenantIdForWrite(), items);
    };
  }
  if (allowed.list) {
    traces.list = async (q) => {
      const t = await oneSpace('list');
      return (await import('@/trace/session-list.ts')).listSessionTraces(owner, t.readTenantId()!, q);
    };
  }
  if (allowed.adopt) {
    traces.adopt = async (items, opts) => {
      const t = await oneSpace('adopt');
      const target = t.tenantIdForWrite();
      if (target === t.DEFAULT_TENANT_ID) throw new Error('host.traces.adopt moves sessions into a non-default space: name one with X-Oracle-Tenant');
      const tokens = t.parseTenantTokens();
      if (!Object.hasOwn(tokens, target) || typeof tokens[target] !== 'string' || !tokens[target]) throw new Error(`host.traces.adopt moves sessions only into a space with its own token: set ORACLE_TENANT_TOKENS for ${target}`);
      const [{ checkAdoptItems }, { adoptSessionTraces }] = await Promise.all([import('@/trace/session-check.ts'), import('@/trace/session-adopt.ts')]);
      checkAdoptItems(items, opts);
      return adoptSessionTraces(owner, target, items, opts);
    };
  }
  return traces;
}
