/**
 * Markdown file parsers for resonance, learning, and retrospective files
 */

import type { OracleDocument } from '../types.ts';
import { extractConcepts, mergeConceptsWithTags } from './concepts.ts';
import { inferProjectFromPath } from './discovery.ts';
import { parseFrontmatterTags, parseFrontmatterProject, parseFrontmatterString, parseFrontmatterList, parseFrontmatterTime, parseFrontmatterDocType, stripFrontmatter, withTierHint } from './frontmatter.ts';

/**
 * Parse resonance markdown into granular documents
 * Splits by ### headers, extracts bullet sub-documents
 */
export function parseResonanceFile(filename: string, content: string, sourceFileOverride?: string): OracleDocument[] {
  const documents: OracleDocument[] = [];
  const sourceFile = sourceFileOverride || `\u03c8/memory/resonance/${filename}`;
  const now = Date.now();

  const fileTags = parseFrontmatterTags(content);
  const fileProject = parseFrontmatterProject(content) || inferProjectFromPath(sourceFile);

  const sections = content.split(/^###\s+/m).filter(s => s.trim());

  sections.forEach((section, index) => {
    const lines = section.split('\n');
    const title = lines[0].trim();
    const body = lines.slice(1).join('\n').trim();
    if (!body) return;

    const id = `resonance_${filename.replace('.md', '')}_${index}`;
    const extracted = extractConcepts(title, body);
    documents.push({
      id, type: 'principle', source_file: sourceFile,
      content: `${title}: ${body}`,
      concepts: mergeConceptsWithTags(extracted, fileTags),
      created_at: now, updated_at: now, project: fileProject || undefined
    });

    const bullets = body.match(/^[-*]\s+(.+)$/gm);
    if (bullets) {
      bullets.forEach((bullet, bulletIndex) => {
        const bulletText = bullet.replace(/^[-*]\s+/, '').trim();
        const bulletConcepts = extractConcepts(bulletText);
        documents.push({
          id: `${id}_sub_${bulletIndex}`, type: 'principle', source_file: sourceFile,
          content: bulletText,
          concepts: mergeConceptsWithTags(bulletConcepts, fileTags),
          created_at: now, updated_at: now, project: fileProject || undefined
        });
      });
    }
  });

  return withTierHint(documents, content);
}

/**
 * Parse learning markdown into documents
 * Splits by ## headers, falls back to whole-file document
 */
export function parseLearningFile(filename: string, content: string, sourceFileOverride?: string): OracleDocument[] {
  const documents: OracleDocument[] = [];
  const sourceFile = sourceFileOverride || `\u03c8/memory/learnings/${filename}`;
  const now = Date.now();

  const frontmatterId = parseFrontmatterString(content, ['arra_id', 'id']);
  const baseId = frontmatterId || `learning_${filename.replace('.md', '')}`;
  const docType = parseFrontmatterDocType(content, ['arra_type', 'type'], 'learning');
  const fileTags = mergeConceptsWithTags(
    parseFrontmatterTags(content),
    parseFrontmatterList(content, ['arra_concepts', 'concepts']),
  );
  const fileProject = parseFrontmatterProject(content) || inferProjectFromPath(sourceFile);
  const createdAt = parseFrontmatterTime(content, ['arra_created', 'indexed_at', 'created']) || now;
  const updatedAt = parseFrontmatterTime(content, ['updated_at', 'arra_created', 'indexed_at', 'created']) || createdAt;
  const bodyContent = stripFrontmatter(content).trim() || content;

  const title = parseFrontmatterString(content, ['title']) || filename.replace('.md', '');

  const sections = /^##\s+/m.test(bodyContent) ? bodyContent.split(/^##\s+/m).filter(s => s.trim()) : [];

  sections.forEach((section, index) => {
    const lines = section.split('\n');
    const sectionTitle = lines[0].trim();
    const body = lines.slice(1).join('\n').trim();
    if (!body) return;

    const id = `learning_${filename.replace('.md', '')}_${index}`;
    const extracted = extractConcepts(sectionTitle, body);
    documents.push({
      id: frontmatterId ? `${frontmatterId}_${index}` : id, type: docType, source_file: sourceFile,
      content: `${title} - ${sectionTitle}: ${body}`,
      concepts: mergeConceptsWithTags(extracted, fileTags),
      created_at: createdAt, updated_at: updatedAt, project: fileProject || undefined
    });
  });

  if (documents.length === 0) {
    const extracted = extractConcepts(title, bodyContent);
    documents.push({
      id: baseId, type: docType, source_file: sourceFile,
      content: bodyContent, concepts: mergeConceptsWithTags(extracted, fileTags),
      created_at: createdAt, updated_at: updatedAt, project: fileProject || undefined
    });
  }

  return withTierHint(documents, content);
}

/**
 * Parse distillation markdown into documents
 * L1–L4 brain-compression artifacts produced by /distill skill.
 * Splits by ## headers, falls back to whole-file document.
 */
export function parseDistillationFile(filename: string, content: string, sourceFileOverride?: string): OracleDocument[] {
  const documents: OracleDocument[] = [];
  const sourceFile = sourceFileOverride || `ψ/memory/distillations/${filename}`;
  const now = Date.now();

  const fileTags = parseFrontmatterTags(content);
  const fileProject = parseFrontmatterProject(content) || inferProjectFromPath(sourceFile);

  const titleMatch = content.match(/^title:\s*(.+)$/m);
  const title = titleMatch ? titleMatch[1] : filename.replace('.md', '');

  const sections = content.split(/^##\s+/m).filter(s => s.trim());

  sections.forEach((section, index) => {
    const lines = section.split('\n');
    const sectionTitle = lines[0].trim();
    const body = lines.slice(1).join('\n').trim();
    if (!body) return;

    const id = `distillation_${filename.replace('.md', '')}_${index}`;
    const extracted = extractConcepts(sectionTitle, body);
    documents.push({
      id, type: 'distillation', source_file: sourceFile,
      content: `${title} - ${sectionTitle}: ${body}`,
      concepts: mergeConceptsWithTags(extracted, fileTags),
      created_at: now, updated_at: now, project: fileProject || undefined
    });
  });

  if (documents.length === 0) {
    const extracted = extractConcepts(title, content);
    documents.push({
      id: `distillation_${filename.replace('.md', '')}`, type: 'distillation', source_file: sourceFile,
      content, concepts: mergeConceptsWithTags(extracted, fileTags),
      created_at: now, updated_at: now, project: fileProject || undefined
    });
  }

  return withTierHint(documents, content);
}

// Moved out so parser.ts keeps room under the 250-line cap; importers keep using parser.ts.
export { parseRetroFile } from './parse-retro.ts';
export { parseSecurityCorpusFile } from './parse-security-corpus.ts';
