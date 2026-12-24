// A JSON export holding a date-only said_at imports again (#3432).
import { expect, test } from 'bun:test';
import { parseVaultJsonExport } from '@/cli/commands/import.ts';

const file = (saidAt: unknown) => JSON.stringify({ format: 'json', version: 1, tables: { oracleDocuments: [
  { id: 'a', type: 'learning', sourceFile: 'a.md', concepts: '[]', createdAt: 1, updatedAt: 1, indexedAt: 1, saidAt },
] } });

test('a date and a number are read; other text is refused', () => {
  for (const value of ['2026-12-22', 1797897600000, null]) expect(parseVaultJsonExport(file(value))[0].saidAt).toBe(value);
  expect(() => parseVaultJsonExport(file('yesterday'))).toThrow('saidAt must be number or null');
});
