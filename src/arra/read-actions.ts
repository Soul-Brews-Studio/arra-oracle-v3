/** The two dispatch doors, POST /api/arra/vault and /hub (oracle_vault, oracle_hub), take an action in the body. These only read; every other one is the owner's write. */
const READS: Record<string, ReadonlySet<unknown>> = {
  vault: new Set(['search', 'read', 'snapshot_list']),
  hub: new Set(['nodes', 'hubs', 'discover']),
};

export const isReadAction = (door: string, args: unknown): boolean => READS[door]?.has((args as { action?: unknown } | null | undefined)?.action) ?? false;
