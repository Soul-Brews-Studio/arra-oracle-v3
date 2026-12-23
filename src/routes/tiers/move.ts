import { t } from 'elysia';
import { getSetting, sqlite } from '@/db/index.ts';
import { REPO_ROOT } from '@/config.ts';
import { tenantSql } from '@/middleware/tenant.ts';
import { moveDocument } from '@/tiers/move.ts';
import { loadHumanMove, loadTiers } from '@/tiers/store.ts';
import { sharedWith } from '@/tiers/validate.ts';
import type { TierShare } from '@/tiers/types.ts';
import { callerIsGuest } from '@/mcp/caller.ts';
import { denyStoreAdmin } from '@/server/store-admin-gate.ts';
import { WITH_LISTED_ORIGINS, storeAdminDenied } from '@/server/store-admin.ts';
import { viaMcp } from '../learn/tier.ts';
import { route } from '../route.ts';

export interface MoveOptions {
  /** The vault root a note's source_file is relative to; defaults to ORACLE_REPO_ROOT, then the configured root. */
  repoRoot?: () => string;
  /** Set on the server's mount, where a move that shares a note asks for a store admin. */
  applyAdmin?: { env?: Record<string, string | undefined> };
}

/** Would a paired oracle read this note in `target` that cannot read it in the tier it is in? A note is shared by moving it, and sharing is the owner's. */
function moveShares(sourceFile: string, target: string): boolean {
  const tiers = loadTiers(getSetting);
  const share = (key: string | null): TierShare | undefined => tiers.find((t) => t.key === key && t.enabled)?.shared;
  const to = tiers.find((t) => t.key === target)?.shared; // switched off or not: a note stays there when the tier is switched on
  if (to !== true && !to?.length) return false;
  const { clause, params } = tenantSql('d');
  const rows = sqlite.query(`SELECT DISTINCT d.tier FROM oracle_documents d WHERE d.source_file = ? ${clause}`).all(sourceFile, ...params) as Array<{ tier: string | null }>;
  return rows.some(({ tier }) => { const now = share(tier); return to === true ? now !== true : to.some((peer) => !sharedWith(now, peer)); });
}

/**
 * With `human_move` off (the default) a person may only Delete (move to archive) and Restore (archive back to the
 * tier the note left, or learning). Agents over MCP move anywhere. A marker header, not a credential: it is the
 * same token either way.
 */
function personMayMove(sourceFile: string, target: string): boolean {
  if (target === 'archive') return true;
  const { clause, params } = tenantSql('d');
  const row = sqlite.query(`SELECT tier, previous_tier FROM oracle_documents d WHERE d.source_file = ? ${clause} LIMIT 1`)
    .get(sourceFile, ...params) as { tier: string | null; previous_tier: string | null } | null;
  return row?.tier === 'archive' && (target === row.previous_tier || target === 'learning');
}

export default route('POST /api/tiers/move', (app, path, options: MoveOptions = {}) => app.post(path, ({ body, set, request }) => {
  if (!viaMcp(request) && !loadHumanMove(getSetting) && !personMayMove(body.source_file, body.tier)) {
    set.status = 403;
    return { ok: false, error: 'moving is agent-only', hint: 'Delete and Restore stay open; switch on human_move to let people move notes' };
  }
  if (moveShares(body.source_file, body.tier)) {
    if (callerIsGuest()) { set.status = 403; return { ok: false, error: 'this tier is shared with paired oracles: moving a note into it needs the master token' }; }
    const denied = options.applyAdmin ? storeAdminDenied(request, options.applyAdmin.env ?? process.env, request.method, WITH_LISTED_ORIGINS) : null;
    if (denied) return denyStoreAdmin(request, set, denied);
  }
  const root = options.repoRoot?.() ?? (process.env.ORACLE_REPO_ROOT || REPO_ROOT);
  const result = moveDocument(sqlite, { sourceFile: body.source_file, tier: body.tier }, loadTiers(getSetting), root);
  if (!result.ok) {
    set.status = result.status;
    return { ok: false, error: result.error };
  }
  return { ok: true, wrote: result.wrote, reindexed: result.reindexed };
}, {
  body: t.Object({ source_file: t.String({ minLength: 1 }), tier: t.String({ minLength: 1 }) }),
  detail: { tags: ['memory'], summary: 'Move a note to a tier (people: only Delete/Restore unless human_move is on; agents over MCP: any tier)' },
}));
