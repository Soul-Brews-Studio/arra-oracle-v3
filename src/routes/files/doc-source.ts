import { NAMED_BY_CALLER, NAMED_BY_OWNER } from '@/server/indexed-source.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { SOURCE_FILE_OTHER_SPACE, sourceFileTaken } from '../learn/claim.ts';
import { learningSourcePath, safeLearningSourceFile } from '../learn/safety.ts';
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import { nameTaken } from '@/util/dir-inside.ts';
import { getVaultPsiRoot } from '@/vault/discovery.ts';

/** A .md path under imported/ with no file or link at it, in the server's root or the vault. */
function freeImport(sourceFile: string): boolean {
  if (!/^imported\/.+\.md$/.test(sourceFile)) return false;
  const vault = getVaultPsiRoot();
  return ![process.env.ORACLE_REPO_ROOT || REPO_ROOT, 'path' in vault ? vault.path : null].some((root) => !!root && nameTaken(path.resolve(root, sourceFile)));
}

type Source = { sourceFile: string; createdBy: string } | { status: 400 | 403; error: string };

/**
 * The `source_file` of a document made over POST /api/doc. Without one it is the server's own `imported/<id>.md`. A named one is a relative
 * path that no other space has (the checks of POST /api/learn); a caller who is not the owner names a note under ψ/memory/, or a .md path
 * under imported/ where no file lies (`arra-cli import-obsidian --create-new`). Nothing is written to that path; the text stays in the row.
 */
export function documentSource(id: string, named: unknown, request: Request): Source {
  const own = safeLearningSourceFile(`imported/${id}.md`);
  if (!own?.startsWith('imported/')) return { status: 400, error: 'Invalid document id' };
  const sourceFile = typeof named === 'string' ? safeLearningSourceFile(named) : own;
  if (!sourceFile) return { status: 400, error: 'Invalid source_file: a relative path is needed' };
  const owner = storeAdminDenied(request) === null;
  if (!owner && !freeImport(sourceFile) && !learningSourcePath(sourceFile)) {
    return { status: 403, error: 'source_file must be a .md note under ψ/memory/ or a new .md path under imported/, or left out; any other path takes the owner of this server' };
  }
  if (sourceFileTaken(sourceFile)) return { status: 400, error: SOURCE_FILE_OTHER_SPACE };
  return { sourceFile, createdBy: owner && sourceFile !== own ? NAMED_BY_OWNER : NAMED_BY_CALLER };
}
