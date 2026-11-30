import { entityKey } from '../search/entity-key.ts';
import type { VectorDocument } from './types.ts';

export interface EntitySourceDocument extends VectorDocument {
  metadata: VectorDocument['metadata'] & { tenant_id?: string | number };
}

const MAX_ENTITIES_PER_DOC = 12;
const ENTITY_PATTERN = /\b(?:[A-Z][\p{L}\p{N}._-]*(?:\s+[A-Z][\p{L}\p{N}._-]*){0,3}|[a-z][\p{L}\p{N}]+(?:[-_][a-z0-9][\p{L}\p{N}]*)+)\b/gu;
const STOPWORDS = new Set(['The', 'This', 'That', 'These', 'Those', 'When', 'Where', 'What', 'Why', 'How', 'And', 'But', 'For', 'With', 'From']);

export function entityCollectionName(collection: string): string {
  return `${collection}_entities`;
}

export function extractEntities(text: string, concepts?: unknown): string[] {
  const candidates = new Set<string>();
  for (const concept of conceptValues(concepts)) addEntity(candidates, concept);
  for (const match of text.matchAll(ENTITY_PATTERN)) addEntity(candidates, match[0]);
  return [...candidates].slice(0, MAX_ENTITIES_PER_DOC);
}

export function entityDocumentsFor(doc: EntitySourceDocument): VectorDocument[] {
  // Id = the SAME canonical entityKey the SQL entity-link side uses (Unicode-safe,
  // case/punctuation folding), first occurrence wins so one id never has two source
  // rows (ambiguous LanceDB merge-insert). An empty key (symbol-only entity such as
  // an emoji concept) is SKIPPED, exactly like entity-ranking.ts `if (!key) continue`:
  // a literal "entity" fallback diverges from SQL and collapses every such entity
  // onto `<doc>:entity:entity`. (Ported from tt3p 00537ff6 + e949ad3e.)
  const byId = new Map<string, VectorDocument>();
  for (const entity of extractEntities(doc.document, doc.metadata.concepts)) {
    const key = entityKey(entity);
    if (!key) continue;
    const id = `${doc.id}:entity:${key}`;
    if (byId.has(id)) continue;
    byId.set(id, {
      id,
      document: entity,
      metadata: {
        entity,
        source_doc_id: doc.id,
        tenant_id: doc.metadata.tenant_id ?? '',
        type: 'entity',
      },
    });
  }
  return [...byId.values()];
}

function addEntity(out: Set<string>, raw: string): void {
  const entity = raw.replace(/\s+/g, ' ').trim();
  if (entity.length < 3 || STOPWORDS.has(entity)) return;
  out.add(entity);
}

function conceptValues(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((item): item is string => typeof item === 'string');
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return raw.split(',').map((item) => item.trim()).filter(Boolean);
  }
}
