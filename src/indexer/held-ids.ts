/**
 * An id is one key for all spaces. A private note may have the one a person types into the head of his own file (`id: idea-two`), or the one his
 * file's name gives. The takeover guard would refuse his note then, on every run, and its sections would look like parts of the private one. So it
 * is stored under an id of its own: the one its name gives, or else its path. The private row stays as it is. It may as well have the id of one
 * section, or of one piece of it: that one gets another id, with its number still in it.
 */
import type { Database } from 'bun:sqlite';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import type { OracleDocument } from '../types.ts';

/** The id of a note, and what a section of it and a piece of that have behind it: `<id>_<n>__chunk_<m>`. */
const PARTS = /^(.*?)((?:_\d+)?)((?:__chunk_\d+)?)$/s;

/** Gives every document of `tenantId` whose id a private space holds another one, in place. */
export function freeOfPrivateIds(sqlite: Database, documents: OracleDocument[], tenantId: string): void {
  const spaces = [...privateSpaces()].filter((space) => space !== canonicalSpaceId(tenantId));
  if (!spaces.length || !documents.length) return;
  const held = new Set((sqlite.query(`SELECT id FROM oracle_documents WHERE lower(tenant_id) IN (${spaces.map(() => '?').join(',')})`).all(...spaces) as Array<{ id: string }>).map(({ id }) => id));
  if (held.size) for (const doc of documents) {
    const [, id = '', section = '', piece = ''] = PARTS.exec(doc.id)!, isHeld = (one: string) => [one, one + section, one + section + piece].some((each) => held.has(each));
    if (!isHeld(id)) continue;
    const file = doc.source_file.replace(/\.md$/, ''), free = [file.slice(file.lastIndexOf('/') + 1), file].map((name) => `learning_${name}`).find((one) => !isHeld(one));
    if (free) doc.id = free + section + piece;
  }
}
