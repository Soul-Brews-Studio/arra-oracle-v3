/** POST /api/arra/vault: one entry point for the MCP arra_vault tool, { action, ...args } → the vault and search actions. */
import { route } from '../route.ts';
import { isReadAction } from '@/arra/read-actions.ts';
import { denied, failed, writeRefusal } from './guard.ts';
import { isBareSnapshotName, shareNote, snapshotAction, syncAll } from './vault-actions.ts';
import { readDoc, searchAction } from './search-actions.ts';

export default route('POST /api/arra/vault', (app, path) => app.post(path, async ({ body, set, request }) => {
  const refused = isReadAction('vault', body) ? null : writeRefusal(request);
  if (refused) return denied(set, refused.status, refused.error);
  const { action, ...args } = (body ?? {}) as Record<string, any>;
  try {
    if (action === 'share') return await shareNote(args);
    if (action === 'sync') return await syncAll(args.vault);
    if (action === 'search') return await searchAction(String(args.q ?? args.query ?? ''), args.limit);
    if (action === 'read') return await readDoc(String(args.id ?? ''));
    if (typeof action === 'string' && action.startsWith('snapshot_')) {
      // A folder to push into is the CLI's (POST /api/arra/snapshot/push); this MCP-facing door pushes to a joined hub only.
      if (action === 'snapshot_push' && !String(args.dest ?? '').startsWith('hub:')) return failed(set, 'snapshot_push over MCP/HTTP dispatch needs dest hub:<name>; a folder is the CLI\'s (arra snapshot push <folder>)');
      const src = String(args.src ?? '');
      if (action === 'snapshot_pull' && !src.startsWith('hub:') && !isBareSnapshotName(src)) return failed(set, 'snapshot_pull over MCP/HTTP dispatch needs src hub:<name> or the name of a .tar.zst in the snapshots folder; a folder or file is the CLI\'s (arra snapshot pull <path>)');
      const result = await snapshotAction(action.slice('snapshot_'.length), args);
      if (result.ok === false) set.status = 409;
      return result;
    }
    return failed(set, `unknown arra_vault action: ${action}`);
  } catch (error) { return failed(set, error); }
}, { detail: { tags: ['arra'], summary: 'MCP arra_vault dispatch: share, sync, search, read, snapshot_*' } }));
