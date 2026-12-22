/** notifications/tools/list_changed for tier-made tools (#3432). A client with no open stream just misses it. */
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { announceTierTools, onTierToolsChanged } from '../tiers/tool-changes.ts';
import { currentTierList } from './tier-tools.ts';

export const watchTierTools = (server: Server): (() => void) =>
  onTierToolsChanged(() => { void server.sendToolListChanged().catch(() => { /* not connected */ }); });

/**
 * In HTTP-proxy mode the list is saved by the owning server, so this process compares it around its own
 * oracle_tier_set. A change made there by anyone else is not seen here.
 */
export async function noticingTierTools<T>(base: string | null, toolName: string, run: () => Promise<T>): Promise<T> {
  if (!base || toolName !== 'oracle_tier_set') return run();
  const before = await currentTierList(base);
  const result = await run();
  announceTierTools(before, await currentTierList(base));
  return result;
}
