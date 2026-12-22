import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Notes of a private space whose vector may not match the note (migration 0063, src/vector/private-todo.ts, #3436). Ids only, never text. */
export const privateVectorTodo = sqliteTable('private_vector_todo', {
  tenantId: text('tenant_id').notNull(),
  docId: text('doc_id').notNull(),
  rev: text('rev').notNull(),
  tries: integer('tries').notNull().default(0),
}, (table) => [primaryKey({ columns: [table.tenantId, table.docId] })]);
