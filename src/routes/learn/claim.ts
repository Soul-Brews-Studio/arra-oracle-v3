import { REPO_ROOT } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { groundReader } from '@/middleware/private-ground.ts';
import { privateSpaceOfProject, privateSpaces } from '@/middleware/private-spaces.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { activeTenantId } from '@/middleware/tenant.ts';
import { getVaultPsiRoot } from '@/vault/discovery.ts';
import { privateSpaceOwns } from '@/tools/file-owner.ts';
import { sourceFileClaimedElsewhere } from '@/tools/read-owner.ts';
import { learningRealLocation } from './safety.ts';

export const SOURCE_FILE_OTHER_SPACE = 'Learning sourceFile belongs to another space';
export const PROJECT_OTHER_SPACE = 'Learning project belongs to another space';

/**
 * #3383: a learning may not be pointed at a file another tenant or a private space already has a row on: whoever owns
 * a row on a file may read and tier-move it. Judged on the real file, or on where it would really be when it is not
 * there yet (the real folder plus the name), so another spelling of a folder resolves too. A name in a private space's folder or project is
 * that space's, also where no file lies: a row under it is closed to everybody else, the one who gave it the name included.
 */
export function sourceFileTaken(sourceFile: string): boolean {
  const real = learningRealLocation(sourceFile);
  const root = process.env.ORACLE_REPO_ROOT || REPO_ROOT;
  let vault: string | null = null;
  try { const v = getVaultPsiRoot(); vault = 'path' in v ? v.path : null; } catch { /* no vault */ }
  // The same roots a read judges by (#3388): a link to a file indexed under the vault or ghq root is found too.
  const roots = [root, process.env.GHQ_ROOT, vault];
  const ground = groundReader([root, vault])(sourceFile);
  if (ground && ground !== canonicalSpaceId(activeTenantId())) return true;
  return privateSpaceOwns(sqlite, sourceFile, real, roots, activeTenantId()) || sourceFileClaimedElsewhere(sqlite, sourceFile, real, roots, activeTenantId());
}

/** The same for a project a note is brought to. */
export function projectTaken(project: string | null | undefined): boolean {
  const others = [...privateSpaces()].filter((id) => id !== canonicalSpaceId(activeTenantId()));
  return !!project && others.length > 0 && privateSpaceOfProject(project, others.join(',')) !== undefined;
}
