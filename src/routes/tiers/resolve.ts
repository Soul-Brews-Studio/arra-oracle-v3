import { t } from 'elysia';
import { REPO_ROOT } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { currentTiers } from '@/tiers/api.ts';
import { resolveAll } from '@/tiers/resolve-all.ts';
import { loadOverrides } from '@/tiers/store.ts';
import { denyStoreAdmin } from '@/server/store-admin-gate.ts';
import { WITH_LISTED_ORIGINS, storeAdminDenied } from '@/server/store-admin.ts';
import { route } from '../route.ts';

/** `applyAdmin`: set on the server's mount, where a run that writes asks for a store admin. */
export interface ResolveOptions { repoRoot?: () => string; applyAdmin?: { env?: Record<string, string | undefined> } }

export default route('POST /api/tiers/resolve', (app, path, options: ResolveOptions = {}) => app.post(path, async ({ body, request, set }) => {
  const denied = options.applyAdmin && body?.dry_run === false ? storeAdminDenied(request, options.applyAdmin.env ?? process.env, request.method, WITH_LISTED_ORIGINS) : null;
  if (denied) return denyStoreAdmin(request, set, denied);
  const root = options.repoRoot?.() ?? (process.env.ORACLE_REPO_ROOT || REPO_ROOT);
  return resolveAll(sqlite, currentTiers().tiers, { overrides: loadOverrides(root), vaultRoot: root, dryRun: body?.dry_run !== false });
}, {
  body: t.Optional(t.Object({ dry_run: t.Optional(t.Boolean()) })),
  detail: { tags: ['memory'], summary: 'Re-file every note by the current tier rules: dry run (default) counts the moves, dry_run:false writes the tier column only' },
}));
