import { t } from 'elysia';
import { getSetting, sqlite } from '@/db/index.ts';
import { REPO_ROOT } from '@/config.ts';
import { tenantSql } from '@/middleware/tenant.ts';
import { moveDocument } from '@/tiers/move.ts';
import { loadHumanMove, loadTiers } from '@/tiers/store.ts';
import { moveShares } from '@/tiers/sharing.ts';
import { denyStoreAdmin } from '@/server/store-admin-gate.ts';
import { sharingDenied } from '@/server/note-sharing.ts';
import { viaMcp } from '../learn/tier.ts';
import { route } from '../route.ts';

export interface MoveOptions {
  /** The vault root a note's source_file is relative to; defaults to ORACLE_REPO_ROOT, then the configured root. */
  repoRoot?: () => string;
  /** Set on the server's mount, where the request says who asks; without it a tool calls, for its own caller. */
  applyAdmin?: { env?: Record<string, string | undefined> };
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
  const denied = sharingDenied(moveShares(sqlite, body.source_file, body.tier), options.applyAdmin && request, options.applyAdmin?.env); // no option: a tool's own request
  if (denied) return denyStoreAdmin(request, set, denied);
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
