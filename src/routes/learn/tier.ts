/** The `tier` argument of POST /api/learn and PUT /api/learn/:id (memory tiers, src/tiers/). */
import { REPO_ROOT } from '@/config.ts';
import { getSetting, sqlite } from '@/db/index.ts';
import { loadTiers } from '@/tiers/store.ts';
import { moveDocument, moveRefusal } from '@/tiers/move.ts';

/** Header the MCP proxy sets on the requests it forwards (src/mcp/http-proxy.ts): the call came from an agent. A marker, not a credential. */
export const AGENT_HEADER = 'x-arra-client';
export const viaMcp = (request: Request) => request.headers.get(AGENT_HEADER) === 'mcp';

type Refusal = { status: 400 | 403; body: Record<string, unknown> };

/**
 * A new note may name its tier. Unknown key: 400. An agents-only tier (learning, dream by default) refuses the
 * Studio with 403 {error: "tier is agents-only", tier}; the same call over MCP is allowed. No tier named = the
 * default (learning) and is never refused: existing HTTP clients keep working.
 */
export function createTierRefusal(tier: string | undefined, agent: boolean): Refusal | null {
  if (tier === undefined || tier === '') return null;
  const found = loadTiers(getSetting).find((t) => t.key === tier);
  if (!found) return { status: 400, body: { error: `unknown tier "${tier}"` } };
  if (found.agents_only && !agent) return { status: 403, body: { error: 'tier is agents-only', tier } };
  return null;
}

export function updateTierRefusal(tier: string | undefined): Refusal | null {
  if (tier === undefined) return null;
  return loadTiers(getSetting).some((t) => t.key === tier) ? null : { status: 400, body: { error: `unknown tier "${tier}"` } };
}

/** Why this note's file may not be put on a tier by the caller's space, asked before anything is written. */
export const tierMoveRefusal = (sourceFile: string) => moveRefusal(sqlite, sourceFile, process.env.ORACLE_REPO_ROOT || REPO_ROOT);

/** Put an existing note on `tier`: its own frontmatter (or the override file), then its rows. Editing is open to people on every tier. */
export function moveLearningTo(sourceFile: string, tier: string) {
  return moveDocument(sqlite, { sourceFile, tier }, loadTiers(getSetting), process.env.ORACLE_REPO_ROOT || REPO_ROOT);
}
