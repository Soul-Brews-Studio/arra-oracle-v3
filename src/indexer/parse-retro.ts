/**
 * Retrospective markdown parser (moved out of parser.ts, which re-exports it).
 */

import path from 'path';
import type { OracleDocument } from '../types.ts';
import { extractConcepts, mergeConceptsWithTags } from './concepts.ts';
import { inferProjectFromPath } from './discovery.ts';
import { parseFrontmatterTags, parseFrontmatterProject, withTierHint } from './frontmatter.ts';

/**
 * Parse retrospective markdown
 * Splits by ## headers, skips sections shorter than 50 chars
 */
export function parseRetroFile(relativePath: string, content: string): OracleDocument[] {
  const documents: OracleDocument[] = [];
  const now = Date.now();

  const fileTags = parseFrontmatterTags(content);
  const fileProject = parseFrontmatterProject(content) || inferProjectFromPath(relativePath);

  const sections = content.split(/^##\s+/m).filter(s => s.trim());

  sections.forEach((section, index) => {
    const lines = section.split('\n');
    const sectionTitle = lines[0].trim();
    const body = lines.slice(1).join('\n').trim();
    if (!body || body.length < 50) return;

    const filename = path.basename(relativePath, '.md');
    const id = `retro_${filename}_${index}`;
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
