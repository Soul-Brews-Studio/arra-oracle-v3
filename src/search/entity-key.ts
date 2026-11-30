/** Canonical entity identity shared by the SQL entity-link side and the vector entity-doc ids. No imports (breaks the entity-ranking <-> vector/entities cycle). */
export function entityKey(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
}
