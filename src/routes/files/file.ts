/** GET /api/file — cross-repo file read with path-traversal guard.
 *
 * Defense layers:
 *   1. TypeBox pattern on `path` (see model.ts) rejects "..", null-byte
 *   2. Handler re-checks explicitly so we return the canonical 400 JSON
 *      shape on traversal attempts instead of Elysia's 422 validator body
 *   3. `realpathSync` + relative-path containment confines resolution
 */
import { Elysia } from 'elysia';
import fs from 'fs';
import path from 'path';
import { REPO_ROOT } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { isReadablePath } from '@/server/readable-path.ts';
import { getVaultPsiRoot } from '@/vault/handler.ts';
import { fileQuery } from './model.ts';
import { pathWithinRoot } from './path-security.ts';
import { projectAllowedForTenant } from './tenant.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import { resolvedFileOwnedElsewhere } from '@/tools/read-owner.ts';
import { route } from '../route.ts';

const currentRepoRoot = () => process.env.ORACLE_REPO_ROOT || REPO_ROOT;

/** #3383: a file only another space (or a private space) indexed is not found, whatever its spelling. */
function ownedElsewhere(input: string, file: string, roots: string[]): boolean {
  let real = file;
  try { real = fs.realpathSync(file); } catch { /* not on disk */ }
  return resolvedFileOwnedElsewhere(sqlite, input, real, roots, readTenantId());
}

const isIndexed = (sourceFile: string): boolean => {
  try { return !!sqlite.prepare('SELECT 1 FROM oracle_documents WHERE source_file = ? LIMIT 1').get(sourceFile); } catch { return false; }
};

/** The file's text when it is a note this route may serve (src/server/readable-path.ts), else null: the caller answers 404. */
function serve(target: string, requested: string): Response | null {
  if (!isReadablePath(target, { requested, indexed: isIndexed })) return null;
  return new Response(fs.readFileSync(fs.realpathSync(target), 'utf-8'));
}

export default route('GET /api/file', (app, routePath) => app.get(routePath,
  ({ query, set }) => {
    const filePath = query.path;
    const project = query.project;

    if (!filePath) {
      set.status = 400;
      return { error: 'Missing path parameter' };
    }

    if (project && !projectAllowedForTenant(project)) {
      return new Response('File not found', { status: 404 });
    }

    // SECURITY: Block path traversal attempts (belt-and-suspenders with TypeBox pattern).
    if (filePath.includes('..') || filePath.includes('\0')) {
      set.status = 400;
      return { error: 'Invalid path: traversal not allowed' };
    }

    try {
      // Detect GHQ_ROOT dynamically (no hardcoding).
      let GHQ_ROOT = process.env.GHQ_ROOT;
      if (!GHQ_ROOT) {
        try {
          const proc = Bun.spawnSync(['ghq', 'root']);
          GHQ_ROOT = proc.stdout.toString().trim();
        } catch {
          const root = currentRepoRoot();
          const match = root.match(/^(.+?)\/github\.com\//);
          GHQ_ROOT = match
            ? match[1]
            : path.dirname(path.dirname(path.dirname(root)));
        }
      }
      const root = currentRepoRoot();
      const basePath = project ? path.join(GHQ_ROOT, project) : root;

      // Strip project prefix if source_file already contains it.
      let resolvedFilePath = filePath;
      if (
        project &&
        filePath.toLowerCase().startsWith(project.toLowerCase() + '/')
      ) {
        resolvedFilePath = filePath.slice(project.length + 1);
      }
      const fullPath = path.join(basePath, resolvedFilePath);
      let realPath: string;
      try {
        realPath = fs.realpathSync(fullPath);
      } catch {
        realPath = path.resolve(fullPath);
      }

      const realGhqRoot = fs.realpathSync(GHQ_ROOT);
      const realRepoRoot = fs.realpathSync(root);
      if (
        !pathWithinRoot(realGhqRoot, realPath) &&
        !pathWithinRoot(realRepoRoot, realPath)
      ) {
        set.status = 400;
        return { error: 'Invalid path: outside allowed bounds' };
      }

      const vaultRoot = getVaultPsiRoot();
      const roots = [root, GHQ_ROOT, 'path' in vaultRoot ? vaultRoot.path : ''];
      const notFound = () => new Response('File not found', { status: 404 });

      if (fs.existsSync(fullPath)) {
        if (ownedElsewhere(filePath, fullPath, roots)) return notFound();
        return serve(fullPath, filePath) ?? notFound();
      }

      // Fallback: some files carry a project frontmatter tag but physically
      // live in the universal vault (REPO_ROOT / ORACLE_DATA_DIR / ψ/), not
      // in the project's ghq checkout. Try REPO_ROOT before giving up.
      if (project) {
        const repoFullPath = path.join(root, filePath);
        const realRepoFullPath = path.resolve(repoFullPath);
        if (
          pathWithinRoot(realRepoRoot, realRepoFullPath) &&
          fs.existsSync(repoFullPath)
        ) {
          if (ownedElsewhere(filePath, repoFullPath, roots)) return notFound();
          return serve(repoFullPath, filePath) ?? notFound();
        }
      }

      const vault = vaultRoot;
      if ('path' in vault) {
        const vaultFullPath = path.join(vault.path, filePath);
        const realVaultPath = path.resolve(vaultFullPath);
        const realVaultRoot = fs.realpathSync(vault.path);
        if (
          pathWithinRoot(realVaultRoot, realVaultPath) &&
          fs.existsSync(vaultFullPath)
        ) {
          if (ownedElsewhere(filePath, vaultFullPath, roots)) return notFound();
          return serve(vaultFullPath, filePath) ?? notFound();
        }
      }

      return new Response('File not found', { status: 404 });
    } catch (e: any) {
      return new Response(e.message, { status: 500 });
    }
  },
  {
    query: fileQuery,
    detail: {
      tags: ['files'],
      menu: { group: 'hidden' },
      summary: 'Cross-repo file read with traversal guard',
    },
  },
));
