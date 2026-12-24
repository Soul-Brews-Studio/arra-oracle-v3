/** Whose is a note somebody wants to share by its path or its id? The vault it goes to is read by everybody. */
import type { Database } from 'bun:sqlite';
import path from 'path';
import { REPO_ROOT } from '../config.ts';
import { FTS_CONTENT_BY_ID } from '../search/fts-lookup.ts';
import { privateFileForAllSpaces, resolvedFileOwnedElsewhere } from '../tools/read-owner.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { readTenantId } from '../middleware/tenant.ts';
import { fromPsi, withoutPrivateFiles } from '../vault/private-copies.ts';
import { closedAmong } from '@/indexer/closed-notes.ts';
import { realPlace } from '@/util/state-file.ts';

/** The roots a stored path of this file can be relative to: the folder its ψ is in, and the one its host/owner/repo is in. */
function rootsOf(file: string): string[] {
  const psi = fromPsi(file.split(path.sep).join('/'));
  if (!psi) return [];
  const repo = file.slice(0, file.length - psi.length - 1);
  return [repo, path.resolve(repo, '../../..')];
}

/** Only a note of the caller's own space, and never a private space's, also an old copy of one that lies elsewhere. `real`: where the file is, as the read rule gave it back. */
export function mayShare(sqlite: Database, abs: string, vaults: string[], real: string = realPlace(abs)): boolean {
  const roots = [...new Set([process.env.ORACLE_REPO_ROOT || REPO_ROOT, ...vaults, ...rootsOf(abs), ...rootsOf(real)])];
  if (resolvedFileOwnedElsewhere(sqlite, abs, real, roots, readTenantId()) || privateFileForAllSpaces(abs, real, roots, [])) return false;
  return [abs, real].every((file) => {
    const relativePath = fromPsi(file.split(path.sep).join('/'));
    return !relativePath || withoutPrivateFiles(sqlite, [{ relativePath, fullPath: real }], { roots }).length === 1;
  });
}

/** Is this row a private space's, or an old index copy of such a note? Its caller answers "no document" either way. */
export function noteInPrivateSpace(sqlite: Database, id: string): boolean {
  if (privateSpaces().size === 0) return false;
  const row = sqlite.query('SELECT source_file, tenant_id FROM oracle_documents WHERE id = ?').get(id) as { source_file: string; tenant_id: string | null } | null;
  if (!row) return false;
  const content = (sqlite.query(FTS_CONTENT_BY_ID).get(id) as { content: string } | null)?.content ?? '';
  return isPrivateSpace(row.tenant_id ?? undefined) || closedAmong(sqlite, [id]).size > 0 || withoutPrivateFiles(sqlite, [{ relativePath: row.source_file, content }]).length === 0;
}
