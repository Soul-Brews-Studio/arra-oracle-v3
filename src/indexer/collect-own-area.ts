/**
 * A space's own folder, `ψ/tenants/<space>/`, read by that space's index run only (the walks of the shared folders do not
 * enter it, and vault-scope.ts refuses a private one to anybody else). A file whose note a tool stored has its row
 * already: it is left alone, or every note would be there twice, once under its own id and once as `<space>:<id>`.
 */
import type { Database } from 'bun:sqlite';
import fs from 'fs';
import path from 'path';
import { DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import type { IndexerConfig, OracleDocument } from '../types.ts';
import { spaceRoot } from '../vault/space-files.ts';
import { getAllMarkdownFiles } from './collectors.ts';
import { isIndexCopy, type IdRow } from './index-copy.ts';
import { parsePsiInboxFile } from './inbox-doc-source.ts';
import { parseLearningFile } from './parser.ts';
import { runScope } from './vault-scope.ts';

export function collectOwnArea(sqlite: Database, config: IndexerConfig, space: string): OracleDocument[] {
  if (space === DEFAULT_TENANT_ID) return [];
  const area = spaceRoot(config.repoRoot, space);
  const rows = sqlite.query('SELECT id, source_file, tenant_id, created_by FROM oracle_documents WHERE source_file = ? AND lower(tenant_id) = ?');
  const stored = (rel: string) => (rows.all(rel, space) as IdRow[]).some((row) => !isIndexCopy(row));
  const documents: OracleDocument[] = [];
  for (const [folder, parse] of [
    ['memory', (rel: string, content: string) => parseLearningFile(path.basename(rel), content, rel)],
    ['inbox', parsePsiInboxFile],
  ] as const) {
    const dir = path.join(area, folder);
    if (!fs.existsSync(dir)) continue;
    for (const file of getAllMarkdownFiles(dir, runScope(config))) {
      const rel = path.relative(config.repoRoot, file).split(path.sep).join('/');
      const content = fs.readFileSync(file, 'utf-8');
      if (content.trim() && !stored(rel)) documents.push(...parse(rel, content));
    }
  }
  return documents;
}
