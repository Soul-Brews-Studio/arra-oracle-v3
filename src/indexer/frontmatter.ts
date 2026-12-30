/**
 * Frontmatter parsing for the small YAML subset emitted by Oracle files.
 */

import type { OracleDocument, OracleDocumentType } from '../types.ts';
import { knownTypeKey, typeSwitchedOff } from '../content-types/registry.ts';
import { extractNodeHint } from '../content-types/node.ts';
import { headOf } from './note-head.ts';
import { textHash } from './note-text.ts';

const ORACLE_DOC_TYPES = new Set([
  'principle', 'pattern', 'learning', 'retro', 'distillation', 'security-corpus',
]);

function frontmatterBlock(content: string): string | null {
  return content.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? null;
}

/**
 * A line of the head begins behind a line feed and nowhere else. `^` of a pattern also begins one behind U+2028 and U+2029, which JSON leaves in a value as they are:
 * what a caller gives as the `source` of a note could be any line of its head then, also the `arra_id:` only the server writes.
 */
const lineOf = (head: string, start: string) => head.match(new RegExp(`(?:^|\\n)${start}([^\\n]+)`));

function cleanValue(value: string): string {
  const trimmed = value.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function stripFrontmatter(content: string): string {
  // Only a terminated block: a document opening with a bare `---` rule keeps its text.
  return content.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '');
}

/**
 * The text to put in FTS / the embedder. YAML frontmatter is metadata, not content: indexed
 * verbatim it titled documents `---` and made `MATCH 'tags'` hit every note (#3026).
 * A file that is frontmatter only keeps its raw text rather than indexing nothing.
 */
export function indexableBody(content: string): string {
  return stripFrontmatter(content).trim() || content;
}

export function parseFrontmatterString(content: string, keys: string[]): string | null {
  const frontmatter = frontmatterBlock(content);
  if (!frontmatter) return null;
  for (const key of keys) {
    const match = lineOf(frontmatter, `${key}:\\s*`);
    const value = match ? cleanValue(match[1]) : '';
    if (value) return value;
  }
  return null;
}

export function parseFrontmatterList(content: string, keys: string[]): string[] {
  const raw = parseFrontmatterString(content, keys);
  if (!raw) return [];
  const inner = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
  return inner.split(',').map(t => cleanValue(t).toLowerCase()).filter(Boolean);
}

export function parseFrontmatterTime(content: string, keys: string[]): number | null {
  const raw = parseFrontmatterString(content, keys);
  if (!raw) return null;
  const timestamp = Date.parse(raw);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Warn once per unrecognised type, per process. A document declaring an unknown type is a
 * *different* situation from one declaring none, and the old code could not tell them apart.
 */
const warnedTypes = new Set<string>();

export function parseFrontmatterDocType(content: string, keys: string[], fallback: OracleDocumentType): OracleDocumentType {
  const raw = parseFrontmatterString(content, keys);
  if (!raw) return fallback;                                  // no type declared — fallback is correct
  if (ORACLE_DOC_TYPES.has(raw)) return raw as OracleDocumentType;
  if (knownTypeKey(raw)) return raw as OracleDocumentType; // a content type (decision, or one the owner defined, src/content-types/)

  if (typeSwitchedOff(raw)) return fallback; // a content type the owner switched off: new notes fall back, nothing to warn about

  // A type WAS declared and we do not recognise it. Silently returning the fallback is how a new
  // document type appears to work and then quietly undoes itself: storage.ts writes this value
  // over the row on every reindex, so the type reverts with no error and no diff to notice.
  if (!warnedTypes.has(raw)) {
    warnedTypes.add(raw);
    console.warn(
      `[indexer] unknown document type (${raw.length} chars) — using "${fallback}" instead. ` +
      'Add it to ORACLE_DOC_TYPES in src/indexer/frontmatter.ts, or every document of this type ' +
      'will be demoted on every reindex.',
    );
  }
  return fallback;
}

/**
 * Parse frontmatter tags from markdown content
 * Supports: tags: [a, b, c] or tags: a, b, c
 */
export function parseFrontmatterTags(content: string): string[] {
  return parseFrontmatterList(content, ['tags']);
}

/**
 * Parse frontmatter project from markdown content
 * Returns the project field if found in frontmatter
 * Also extracts project from source field (e.g., "source: rrr: owner/repo")
 */
export function parseFrontmatterProject(content: string): string | null {
  const frontmatter = frontmatterBlock(content);
  if (!frontmatter) return null;

  // First, try direct project: field
  const project = parseFrontmatterString(content, ['project']);
  if (project) return project;

  // Fallback: extract from source field (e.g., "source: rrr: owner/repo")
  const sourceMatch = lineOf(frontmatter, 'source:\\s*rrr:\\s*');
  if (sourceMatch) {
    const repo = sourceMatch[1].trim();
    if (repo && repo.includes('/')) {
      return `github.com/${repo}`;
    }
  }

  // Fallback: known project patterns in source field
  const sourceField = lineOf(frontmatter, 'source:\\s*');
  if (sourceField) {
    const source = sourceField[1].trim().toLowerCase();
    const sourceMapping = process.env.ORACLE_SOURCE_MAPPINGS;
    if (sourceMapping) {
      try {
        const mappings = JSON.parse(sourceMapping) as Record<string, string>;
        for (const [key, project] of Object.entries(mappings)) {
          if (source.includes(key.toLowerCase())) return project;
        }
      } catch { /* ignore invalid JSON */ }
    }
  }

  return null;
}

/** Remember a note's `tier:` frontmatter, whose its head says it is (note-head.ts) (and its node hint, src/content-types/) on its documents; the store resolves it against the tier list (src/tiers/resolve.ts). */
export function withTierHint(docs: OracleDocument[], content: string): OracleDocument[] {
  const text = textHash(indexableBody(content)), head = headOf(content), ownId = parseFrontmatterString(content, ['arra_id']);
  for (const doc of docs) { doc.note_hash = text; doc.head = head; if (ownId) doc.arra_id = ownId; }
  const hint = parseFrontmatterString(content, ['tier']);
  if (hint) for (const doc of docs) doc.tier_hint = hint;
  // Provenance and own fields of the node, from the same frontmatter (one hint per type: a file's docs share one).
  const nodes = new Map<string, ReturnType<typeof extractNodeHint>>();
  for (const doc of docs) {
    if (!nodes.has(doc.type)) nodes.set(doc.type, extractNodeHint(content, doc.type));
    const node = nodes.get(doc.type);
    if (node) doc.node = node;
  }
  return docs;
}
