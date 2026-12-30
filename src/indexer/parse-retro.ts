/**
 * Retrospective markdown parser (moved out of parser.ts, which re-exports it).
 */

import type { OracleDocument } from '../types.ts';
import { extractConcepts, mergeConceptsWithTags } from './concepts.ts';
import { inferProjectFromPath } from './discovery.ts';
import { retroIdKey } from './retro-id-key.ts';
import { parseFrontmatterTags, parseFrontmatterProject, withTierHint } from './frontmatter.ts';

/**
 * Parse retrospective markdown
 * Splits by ## headers, skips sections shorter than 50 chars.
 * The id carries the file's project-first path (retro-id-key.ts); `absolutePath` lets it anchor there
 * whatever the repo root is. The third parameter is the collectors' source override, which retros ignore.
 */
export function parseRetroFile(relativePath: string, content: string, _sourceOverride?: string, absolutePath?: string): OracleDocument[] {
  const documents: OracleDocument[] = [];
  const now = Date.now();

  const fileTags = parseFrontmatterTags(content);
  const fileProject = parseFrontmatterProject(content) || inferProjectFromPath(relativePath);

  const idKey = retroIdKey(relativePath, absolutePath);

  const sections = content.split(/^##\s+/m).filter(s => s.trim());

  sections.forEach((section, index) => {
    const lines = section.split('\n');
    const sectionTitle = lines[0].trim();
    const body = lines.slice(1).join('\n').trim();
    if (!body || body.length < 50) return;

    const id = `retro_${idKey}_${index}`;
    const extracted = extractConcepts(sectionTitle, body);

    documents.push({
      id, type: 'retro', source_file: relativePath,
      content: `${sectionTitle}: ${body}`,
      concepts: mergeConceptsWithTags(extracted, fileTags),
      created_at: now, updated_at: now, project: fileProject || undefined
    });
  });

  return withTierHint(documents, content);
}
