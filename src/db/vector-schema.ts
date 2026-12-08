import { blob, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export function assertSqliteIdentifier(value: string, label = 'SQLite identifier'): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) throw new Error(`Invalid ${label}: ${value}`);
  return value;
}

export function sqliteVecMetadataTable(collectionName: string) {
  return sqliteTable(`${assertSqliteIdentifier(collectionName, 'sqlite-vec collection')}_meta`, {
    id: text('id').primaryKey(),
    document: text('document').notNull(),
    metadata: text('metadata').default('{}').notNull(),
  });
}

export function sqliteVecEmbeddingsTable(collectionName: string) {
  return sqliteTable(`${assertSqliteIdentifier(collectionName, 'sqlite-vec collection')}_vec`, {
    id: text('id').primaryKey(),
    embedding: blob('embedding', { mode: 'buffer' }).notNull(),
    distance: real('distance'),
    k: integer('k'),
  });
}
