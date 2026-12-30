/**
 * "The tier-made tools changed" (#3432), inside one process. commitTiers announces it; each connected MCP server
 * listens and sends notifications/tools/list_changed (src/mcp/tier-notify.ts).
 */
import type { Tier } from './types.ts';

const listeners = new Set<() => void>();

export function onTierToolsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** What the tier-made tools are built from: the switched-on tiers that have a tool. Ladder order, labels and colours are not in it. */
const served = (tiers: readonly Tier[]): string =>
  JSON.stringify(tiers.filter((t) => t.enabled && t.tool).map((t) => [t.key, t.tool]).sort(([a], [b]) => String(a).localeCompare(String(b))));

export function announceTierTools(before: readonly Tier[], after: readonly Tier[]): void {
  if (served(before) === served(after)) return;
  for (const listener of listeners) {
    try { listener(); } catch { /* one client's trouble never breaks the save */ }
  }
}
