/**
 * The tools the memory tiers bring (#3432), read from the tier list on every call. In HTTP-proxy mode the list is the
 * owning server's, and a call runs there (POST /api/tiers/tool/:verb): no tier travels with it.
 */
import { envToolList } from '../config/tool-config-source.ts';
import { ALL_TOOL_NAMES, normalizeToolName } from '../config/tool-groups-core.ts';
import { handleTierTool, tierToolDef } from '../tools/tier-tool.ts';
import type { RuntimeMcpToolManifest } from '../tools/mcp-manifest.ts';
import { defaultTiers } from '../tiers/defaults.ts';
import { loadTiers } from '../tiers/store.ts';
import { takenToolNames, tierTools } from '../tiers/tools.ts';
import type { Tier } from '../tiers/types.ts';
import { proxyRest } from './http-proxy.ts';
import { tenantIdFromMcpArgs } from './tenant.ts';
import { currentTenantId, runWithTenant } from '../middleware/tenant.ts';

/** `listed: false` = no tier serves it now: it is not in tools/list, and a call gets the refusal that says how to fix it. */
export type TierMcpTool = RuntimeMcpToolManifest & { tierTool: { listed: boolean } };
export const tierToolOf = (tool: RuntimeMcpToolManifest): { listed: boolean } | undefined => (tool as Partial<TierMcpTool>).tierTool;

/**
 * The tool switches for a tier-made tool: it is a second door to oracle_learn, so it is off whenever that is (group knowledge,
 * oracle_learn by name). Its own name blocks it too, and ORACLE_ENABLED_TOOLS stays a strict allow-list. The env is read here
 * because the config loader knows core names only.
 */
export function tierToolOff(name: string, knowledgeOn: boolean, disabled: ReadonlySet<string>, blocked: ReadonlySet<string>, allowed: ReadonlySet<string>): boolean {
  const env = (key: string) => envToolList(key)?.map(normalizeToolName);
  const allow = env('ORACLE_ENABLED_TOOLS');
  if (env('ORACLE_DISABLED_TOOLS')?.includes(name)) return true;
  if (allow?.includes(name)) return false;
  if (allow?.some((tool) => ALL_TOOL_NAMES.has(tool))) return true; // an allow-list naming no core tool is ignored, as for core
  if (allowed.has(name)) return false;
  return blocked.has(name) || !knowledgeOn || disabled.has('oracle_learn');
}

export async function currentTierList(base: string | null): Promise<Tier[]> {
  if (!base) return loadTiers((await import('../db/index.ts')).getSetting);
  try {
    // tools/list runs in no tenant: ask as the space this process is pinned to, or a named space's token is refused
    const space = currentTenantId() ?? tenantIdFromMcpArgs({});
    const { ok, payload } = await runWithTenant(space, () => proxyRest(base, 'GET', '/api/tiers'));
    const tiers = (payload as { tiers?: Tier[] } | null)?.tiers;
    if (ok && Array.isArray(tiers)) return tiers;
  } catch { /* unreachable: the shipped tools stay listed, and the call answers with why */ }
  return defaultTiers();
}

export async function tierMcpTools(base: string | null, loaded: Iterable<string>): Promise<TierMcpTool[]> {
  const taken = new Set([...takenToolNames(), ...loaded]);
  const served = tierTools(await currentTierList(base), taken);
  const shipped = tierTools(defaultTiers(), taken).filter((d) => !served.some((t) => t.tool.verb === d.tool.verb));
  return [...served, ...shipped.map((tier) => ({ ...tier, enabled: false }))].map((tier) => {
    const { verb } = tier.tool;
    return {
      ...tierToolDef(tier), group: 'knowledge', readOnly: false, enabledByDefault: true, handlerId: `tier:${tier.key}`, tierTool: { listed: tier.enabled },
      handler: async (input, runtime) => {
        if (!base) return handleTierTool(await runtime.getToolCtx(), verb, input);
        const { ok, payload } = await proxyRest(base, 'POST', `/api/tiers/tool/${verb}`, input ?? {});
        return { content: [{ type: 'text', text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2) }], ...(ok ? {} : { isError: true }) };
      },
    } satisfies TierMcpTool;
  });
}
