/**
 * Oracle Read Handler
 *
 * Read full document content by file path or document ID.
 * Resolves vault paths, ghq paths, and symlinks server-side.
 */

import fs from 'fs';
import path from 'path';
import type { ToolContext, ToolResponse, OracleReadInput } from './types.ts';
import { currentTenantId, readTenantId } from '../middleware/tenant.ts';
import { projectMatchesTenant } from '../middleware/tenant-project.ts';
import { notPrivateSql } from '../middleware/private-spaces.ts';
import { noteRead } from './read-log.ts';
import { copyOfOtherSpace, fileOwnedElsewhere, privateFileForAllSpaces, resolvedFileOwnedElsewhere, retargetedFileOwnedElsewhere, retargetedLearningRow, sameSourceFile, tenantPathOwner } from './read-owner.ts';
import { postedOnAnothersFile, privateSpaceOwns } from './file-owner.ts';
import { countsAsIndexed, NAMED_BY_CALLER } from '../server/indexed-source.ts';
import { FTS_CONTENT_BY_ID } from '../search/fts-lookup.ts';
import { isReadablePath } from '../server/readable-path.ts';
import { isStateName, realPlace } from '../util/state-file.ts';
import { openRows } from '@/indexer/closed-notes.ts';

let getVaultPsiRootFn: typeof import('../vault/handler.ts').getVaultPsiRoot | null = null;
async function loadGetVaultPsiRoot(): Promise<typeof import('../vault/handler.ts').getVaultPsiRoot> {
  if (!getVaultPsiRootFn) getVaultPsiRootFn = (await import('../vault/handler.ts')).getVaultPsiRoot;
  return getVaultPsiRootFn;
}

export const readToolDef = {
  name: 'oracle_read',
  description: 'Read full content of an Oracle document by file path or document ID. Use after oracle_search to retrieve complete file contents. Resolves vault paths, ghq paths, and symlinks server-side.',
  inputSchema: {
    type: 'object',
    properties: {
      file: {
        type: 'string',
        description: 'Source file path from search results (e.g., "ψ/memory/learnings/file.md" or "github.com/org/repo/ψ/...")',
      },
      id: {
        type: 'string',
        description: 'Document ID from oracle_search results. Looks up source_file from DB.',
      },
    },
  },
};

/** Detect GHQ_ROOT — same logic as /api/file in server.ts */
function detectGhqRoot(repoRoot: string): string {
  let ghqRoot = process.env.GHQ_ROOT;
  if (!ghqRoot) {
    try {
      const proc = Bun.spawnSync(['ghq', 'root']);
      ghqRoot = proc.stdout.toString().trim();
    } catch {
      const match = repoRoot.match(/^(.+?)\/github\.com\//);
      ghqRoot = match ? match[1] : path.dirname(path.dirname(path.dirname(repoRoot)));
    }
  }
  return ghqRoot;
}

function notFound(idOrFile: string): ToolResponse {
  return {
    content: [{ type: 'text', text: JSON.stringify({ error: `Document not found: ${idOrFile}` }) }],
    isError: true,
  };
}

/** For a read by path: one answer for a file that is not there and for one that is another space's, or anybody could ask of a name whether a private note has it. */
function noSuchFile(file: string, project: string | null = null): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify({ error: `File not found: ${file}`, source_file: file, ...(project ? { project } : {}) }) }], isError: true };
}

function usageError(): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify({ error: 'Provide file or id parameter' }) }], isError: true };
}

function inputString(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

function extractProject(filePath: string): { project: string; remainder: string } | null {
  const match = filePath.match(/^(github\.com\/[^/]+\/[^/]+)\/(.*)/);
  if (match) return { project: match[1], remainder: match[2] };
  return null;
}

function isWithinPath(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

function existingPathInside(root: string, relativePath: string): string | null {
  try {
    const realRoot = fs.realpathSync(root);
    const candidate = path.resolve(realRoot, relativePath);
    if (!isWithinPath(candidate, realRoot) || !fs.existsSync(candidate)) return null;
    const realCandidate = realPlace(candidate);
    return isWithinPath(realCandidate, realRoot) && !isStateName(realCandidate) ? realCandidate : null;
  } catch {
    return null;
  }
}

/**
 * Try to resolve a source_file path to a readable absolute path.
 * Returns the absolute path if found, null otherwise.
 */
async function resolveFilePath(
  sourceFile: string,
  repoRoot: string,
  ghqRoot: string,
): Promise<string | null> {
  // 1. Try direct from repoRoot (handles "ψ/memory/..." paths)
  const directPath = existingPathInside(repoRoot, sourceFile);
  if (directPath) return directPath;

  // 2. Try ghq project path (handles "github.com/org/repo/ψ/..." paths)
  const extracted = extractProject(sourceFile);
  if (extracted) {
    const projectPath = existingPathInside(ghqRoot, path.join(extracted.project, extracted.remainder));
    if (projectPath) return projectPath;
  }

  // 3. Try vault fallback
  const getVaultPsiRoot = await loadGetVaultPsiRoot();
  const vault = getVaultPsiRoot();
  if ('path' in vault) {
    const vaultPath = existingPathInside(vault.path, sourceFile);
    if (vaultPath) return vaultPath;
  }

  return null;
}

/** Security check: verify resolved path is within allowed roots */
function isPathAllowed(resolvedPath: string, repoRoot: string, ghqRoot: string): boolean {
  try {
    const realGhq = fs.realpathSync(ghqRoot);
    if (isWithinPath(resolvedPath, realGhq)) return true;
  } catch { /* ghq root may not exist */ }

  try {
    const realRepo = fs.realpathSync(repoRoot);
    if (isWithinPath(resolvedPath, realRepo)) return true;
  } catch { /* unlikely */ }

  return false;
}

export async function handleRead(ctx: ToolContext, input: OracleReadInput): Promise<ToolResponse> {
  if (input == null || typeof input !== 'object') return usageError();
  const { file: rawFile, id: rawId } = input as { file?: unknown; id?: unknown };
  const file = inputString(rawFile);
  const id = inputString(rawId);

  if (!file && !id) return usageError();

  let sourceFile = file;
  let project: string | null = null;
  let judgeResolved = !id; // an id read: only for a learning row outside its own folder (#3388) or a posted document
  // No tenant = the default tenant (#3313); the project check below is for a named tenant only.
  const tenantId = readTenantId();
  const namedTenant = currentTenantId();
  const gone = () => (id ? notFound(id) : noSuchFile(sourceFile!));

  // ID lookup: resolve source_file from DB
  if (id) {
    type IdRow = { source_file: string; project: string | null; type: string | null; tenant_id: string | null; created_by: string | null };
    // An all-spaces read (no tenantId) skips private spaces' rows, as every list does (#3388).
    const hide = tenantId ? { clause: '', params: [] as string[] } : notPrivateSql('oracle_documents');
    const row = ctx.sqlite.prepare(`SELECT source_file, project, type, tenant_id, created_by FROM oracle_documents WHERE id = ? ${tenantId ? 'AND lower(tenant_id) = ?' : hide.clause}${openRows(ctx.sqlite, 'oracle_documents')}`)
      .get(id, ...(tenantId ? [tenantId.toLowerCase()] : hide.params)) as IdRow | null;

    if (!row) return notFound(id);
    if (retargetedLearningRow(ctx.sqlite, row, tenantId)) return notFound(id); // #3383, #3388
    // The id's own row decides the file; file= may only repeat it (#3383).
    if (file && !sameSourceFile(file, row.source_file, ctx.repoRoot)) return notFound(file);
    sourceFile = row.source_file;
    project = row.project;
    judgeResolved = row.created_by === NAMED_BY_CALLER || row.type === 'learning' && !/(^|\/)ψ\/memory\/learnings\//i.test(row.source_file);
  }

  const fileProject = sourceFile ? extractProject(sourceFile)?.project ?? null : null;
  const sourceProject = project ?? fileProject;
  // A row found by id under this tenant is its own, whatever its project (a `library` book): the check is for reads by path.
  if (namedTenant && !(id && tenantId) && sourceProject && !projectMatchesTenant(sourceProject, namedTenant)) {
    return gone();
  }
  const pathTenant = tenantId && sourceFile ? tenantPathOwner(sourceFile) : null;
  if (tenantId && pathTenant && pathTenant !== tenantId) return gone();
  if (!id && sourceFile && fileOwnedElsewhere(ctx.sqlite, sourceFile, tenantId)) return gone();
  // #3388, all-spaces: the row's project AND the file's own, before any file or indexed text is served.
  if (!tenantId && privateFileForAllSpaces(sourceFile!, null, [], [project, fileProject])) return gone();
  const ghqRoot = detectGhqRoot(ctx.repoRoot);
  const resolvedPath = await resolveFilePath(sourceFile!, ctx.repoRoot, ghqRoot);
  const vault = await loadGetVaultPsiRoot().then((fn) => fn()).catch(() => null); // eager: a ghq spelling of a vault note needs it
  const roots = [ctx.repoRoot, ghqRoot, vault && 'path' in vault ? vault.path : null];
  // A private space's file is opened through no other space's row, its indexed text included.
  if (privateSpaceOwns(ctx.sqlite, sourceFile!, resolvedPath, roots, tenantId)) return gone();
  // File found on disk: inside the read rule (src/server/readable-path.ts), then not owned by another space (#3383)
  const indexed = (rel: string) => countsAsIndexed(ctx.sqlite, rel);
  if (resolvedPath && isPathAllowed(resolvedPath, ctx.repoRoot, ghqRoot) && isReadablePath(resolvedPath, { requested: sourceFile!, indexed })) {
    if (!tenantId && privateFileForAllSpaces(sourceFile!, resolvedPath, roots, [project, fileProject])) return gone();
    if (!id && postedOnAnothersFile(ctx.sqlite, sourceFile!, resolvedPath, roots, tenantId)) return gone();
    if (judgeResolved && (resolvedFileOwnedElsewhere(ctx.sqlite, sourceFile!, resolvedPath, roots, tenantId)
      || (!!id && retargetedFileOwnedElsewhere(ctx.sqlite, resolvedPath, roots, tenantId)))) return gone();
    if (id && copyOfOtherSpace(ctx.sqlite, sourceFile!, resolvedPath, roots, tenantId)) return notFound(id);
    const content = fs.readFileSync(resolvedPath, 'utf-8');
    await noteRead(ctx, id, sourceFile, project);
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          content,
          source_file: sourceFile,
          resolved_path: resolvedPath,
          source: 'file',
          ...(project ? { project } : {}),
        }),
      }],
    };
  }

  // Fallback: try FTS indexed content (if we have an id)
  if (id) {
    const ftsRow = ctx.sqlite.prepare(FTS_CONTENT_BY_ID).get(id) as { content: string } | null;

    if (ftsRow) {
      await noteRead(ctx, id, sourceFile, project);
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            content: ftsRow.content,
            source_file: sourceFile,
            resolved_path: null,
            source: 'fts_cache',
            ...(project ? { project } : {}),
          }),
        }],
      };
    }
  }

  return noSuchFile(sourceFile!, project);
}
