/** Canonical entity identity shared by the SQL entity-link side and the vector entity-doc ids. No imports (breaks the entity-ranking <-> vector/entities cycle).
 * Marks (\p{M}) are part of a word: Thai vowels and tone marks are marks, and dropping them turned เชียงใหม่ into
 * "เช-ยงใหม" and made ใหม่ and ใหม one key. */
export function entityKey(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
}
