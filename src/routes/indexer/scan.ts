import { t } from 'elysia';
import fs from 'fs';
import path from 'path';
import { REPO_ROOT } from '@/config.ts';
import { getAllMarkdownFiles } from '@/indexer/collectors.ts';
import { normalizeIndexerRepoRoot, resolveIndexerRepoRoot } from '@/indexer/runner.ts';
import { sqlite } from '@/db/index.ts';
import { hiddenPlaces } from '@/vault/space-files.ts';
import { vaultOf } from '@/vault/vault-of.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import { route } from '../route.ts';


function detectFileType(relativePath: string): string {
  const segments = relativePath.toLowerCase().split(path.sep).flatMap(segment => segment.split(/[\s._-]+/)).filter(Boolean);
  const has = (...names: string[]) => names.some(name => segments.includes(name));
  const rel = relativePath.toLowerCase();

  if (has('inbox')) return 'inbox';
  if (has('outbox')) return 'outbox';
  if (has('learn')) return 'learn';
  if (has('incubate')) return 'incubate';
  if (has('archive', 'archives', 'archived')) return 'archive';
  if (has('plans', 'plan')) return 'plans';
  if (has('writing', 'writings')) return 'writing';
  if (rel.includes('distillations') || rel.includes('distillation')) return 'distillation';
  if (rel.includes('learnings') || rel.includes('learning')) return 'learning';
  if (rel.includes('retrospectives') || rel.includes('retro')) return 'retro';
  if (rel.includes('resonance') || rel.includes('principle')) return 'principle';
  return 'unknown';
}

export default route('POST /api/indexer/scan', (app, routePath) => app.post(routePath, async ({ body }) => {
  const { sourcePath, types } = body ?? {};
  const repoRoot = sourcePath ? normalizeIndexerRepoRoot(sourcePath) : resolveIndexerRepoRoot();
  const psiPath = path.join(repoRoot, '\u03c8');
  const scanPath = fs.existsSync(psiPath) ? psiPath : repoRoot;

  if (!fs.existsSync(scanPath)) {
    return { error: `Path not found: ${scanPath}`, files: [], total: 0, byType: {}, repoRoot, psiDetected: false };
  }

  const found = getAllMarkdownFiles(scanPath);
  const hidden = hiddenPlaces(sqlite, found, readTenantId(), [REPO_ROOT, vaultOf(sqlite)].filter((root) => root !== null)); // not by the folder that was named
  const allFiles = found.filter((file) => !hidden.has(file));

  const files = allFiles.map(filePath => {
    const stat = fs.statSync(filePath);
    const rel = path.relative(scanPath, filePath);

    const type = detectFileType(rel);

    return {
      path: filePath,
      relativePath: rel,
      size: stat.size,
      type,
      modified: stat.mtimeMs,
    };
  });

  const filtered = types && types.length > 0
    ? files.filter(f => types.includes(f.type))
    : files;

  const byType: Record<string, number> = {};
  for (const f of filtered) {
    byType[f.type] = (byType[f.type] || 0) + 1;
  }

  return {
    files: filtered,
    total: filtered.length,
    byType,
    repoRoot,
    psiPath: fs.existsSync(psiPath) ? psiPath : null,
    psiDetected: fs.existsSync(psiPath),
    canIndexFts: fs.existsSync(psiPath) && filtered.length > 0,
    recommendedAction: fs.existsSync(psiPath) && filtered.length > 0 ? 'POST /api/indexer/reindex' : null,
  };
}, {
  body: t.Optional(t.Object({
    sourcePath: t.Optional(t.String()),
    types: t.Optional(t.Array(t.String())),
  })),
  detail: {
    tags: ['indexer'],
    summary: 'Scan directory for .md files',
  },
}));
