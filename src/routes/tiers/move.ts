import { t } from 'elysia';
import { getSetting, sqlite } from '@/db/index.ts';
import { REPO_ROOT } from '@/config.ts';
import { moveDocument } from '@/tiers/move.ts';
import { loadTiers } from '@/tiers/store.ts';
import { route } from '../route.ts';

export interface MoveOptions {
  /** The vault root a note's source_file is relative to; defaults to ORACLE_REPO_ROOT, then the configured root. */
  repoRoot?: () => string;
}

export default route('POST /api/tiers/move', (app, path, options: MoveOptions = {}) => app.post(path, ({ body, set }) => {
  const root = options.repoRoot?.() ?? (process.env.ORACLE_REPO_ROOT || REPO_ROOT);
  const result = moveDocument(sqlite, { sourceFile: body.source_file, tier: body.tier }, loadTiers(getSetting), root);
  if (!result.ok) {
    set.status = result.status;
    return { ok: false, error: result.error };
  }
  return { ok: true, wrote: result.wrote, reindexed: result.reindexed };
}, {
  body: t.Object({ source_file: t.String({ minLength: 1 }), tier: t.String({ minLength: 1 }) }),
  detail: { tags: ['memory'], summary: 'Move a note to a tier: tier: in its frontmatter, or tier-overrides.json for files we do not own' },
}));
