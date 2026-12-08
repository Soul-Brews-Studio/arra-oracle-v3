// Thai named entities found by OpenThai's NER head, cached per document (oracle_thai_entities, migration 0044)
// by the background worker (src/workers/thai-ner.ts) and merged into the entity links that rank search results.
// Read synchronously on the index path; the model never runs there.
import type { Database } from 'bun:sqlite';
import type { Entity } from './openthai/index.ts';

/** The entity types worth linking documents by. DATE, TIME, MONEY, PERCENT, LEN, PHONE... are left out: they
 * repeat across unrelated documents and would link everything to everything. */
export const LINKED_LABELS = new Set(['PERSON', 'ORGANIZATION', 'LOCATION', 'FACILITY', 'LAW']);
const MAX_PER_DOC = 24;
/** Titles the NER head keeps inside an entity (จังหวัดเชียงใหม่, บริษัทไอแอพ, นายสมชาย). The name without its title
 * is linked as well, since a search usually types the bare name. Longest first, so นางสาว wins over นาง. */
const TITLES = ['นางสาว', 'จังหวัด', 'อำเภอ', 'ตำบล', 'ประเทศ', 'บริษัท', 'มหาวิทยาลัย', 'โรงพยาบาล', 'โรงเรียน', 'ธนาคาร',
  'กระทรวง', 'เมือง', 'เขต', 'แขวง', 'คุณ', 'นาย', 'นาง', 'พี่', 'น้อง', 'ดร.', 'ศ.', 'รศ.', 'ผศ.', 'อ.'].sort((a, b) => b.length - a.length);

export function withoutTitle(text: string): string | null {
  const t = TITLES.find((x) => text.startsWith(x) && [...text.slice(x.length).trim()].length >= 2);
  return t ? text.slice(t.length).trim() : null;
}

export type CachedEntity = { text: string; label: string };

/** Entities to keep from one analysis: linkable types, Thai, at least 2 characters, each text once, at most 24. */
export function linkableEntities(entities: Entity[]): CachedEntity[] {
  const seen = new Set<string>(), out: CachedEntity[] = [];
  for (const e of entities) {
    const text = e.text.replace(/\s+/g, ' ').trim();
    // Thai letters only: the head was trained on Thai news and reads tech English badly (README as LOCATION,
    // serial.log as ORGANIZATION on the hub's vault), and arra's own extractor already links Latin names.
    if (!LINKED_LABELS.has(e.label) || [...text].length < 2 || !/[\u0E01-\u0E5B]/.test(text)) continue;
    for (const form of [text, withoutTitle(text)]) {
      if (!form || seen.has(form) || out.length >= MAX_PER_DOC) continue;
      seen.add(form);
      out.push({ text: form, label: e.label });
    }
  }
  return out;
}

export function contentHash(content: string): string {
  return Bun.hash(content).toString(16);
}

/** The cached Thai entities of a document that still occur in its text (a stale cache never adds an entity the
 * document no longer has). [] when there is no cache row or no table. */
export function cachedThaiEntities(sqlite: Database, documentId: string, content: string): string[] {
  try {
    const row = sqlite.query<{ entities: string }, [string]>('SELECT entities FROM oracle_thai_entities WHERE document_id = ?').get(documentId);
    if (!row) return [];
    return (JSON.parse(row.entities) as CachedEntity[]).map((e) => e.text).filter((t) => content.includes(t));
  } catch (error) {
    if (String(error).includes('no such table')) return [];
    throw error;
  }
}

export function writeThaiEntities(sqlite: Database, input: { documentId: string; tenantId: string; content: string; entities: CachedEntity[]; now?: number }): void {
  sqlite.query(`INSERT INTO oracle_thai_entities (document_id, tenant_id, content_hash, entities, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(document_id) DO UPDATE SET tenant_id = excluded.tenant_id, content_hash = excluded.content_hash,
      entities = excluded.entities, updated_at = excluded.updated_at`)
    .run(input.documentId, input.tenantId, contentHash(input.content), JSON.stringify(input.entities), input.now ?? Date.now());
}
