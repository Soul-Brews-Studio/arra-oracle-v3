import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { activeTenantId, allSpacesActive } from '../middleware/tenant.ts';
import { currentDbRequestId, type DbQueryObserver } from '../middleware/db-context.ts';

export const auditLog = sqliteTable('audit_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  who: text('who').notNull(),
  what: text('what').notNull(),
  when: integer('when').notNull(),
  requestId: text('request_id'),
  /** The space the write was made in (#3388, migration 0061). NULL = a row from before it: only an admin's all-spaces read shows it. */
  tenantId: text('tenant_id'),
}, (table) => [
  index('idx_audit_log_when').on(table.when),
  index('idx_audit_log_request').on(table.requestId),
  index('idx_audit_log_who').on(table.who),
  index('idx_audit_log_tenant').on(table.tenantId, table.id),
]);

export type AuditLogSchema = { auditLog: typeof auditLog };
export type AuditLogDatabase = BunSQLiteDatabase<AuditLogSchema>;
export type AuditLogEntry = typeof auditLog.$inferSelect;
export type AuditLogOptions = {
  actor?: () => string | undefined;
  now?: () => number;
  /** Also audit writes made outside any request (the indexer, jobs, boot). Default: ORACLE_AUDIT_SYSTEM=1. */
  includeSystem?: boolean;
};

const writeOperations = new Set(['insert', 'update', 'delete', 'replace']);

export function normalizeAuditQuery(query: string): string {
  return query.replace(/\s+/g, ' ').trim();
}

function stripLeadingSqlComments(query: string): string {
  let remaining = query.trimStart();
  while (remaining.startsWith('--') || remaining.startsWith('/*')) {
    if (remaining.startsWith('--')) {
      const nextLine = remaining.indexOf('\n');
      remaining = nextLine === -1 ? '' : remaining.slice(nextLine + 1).trimStart();
      continue;
    }
    const commentEnd = remaining.indexOf('*/');
    if (commentEnd === -1) return '';
    remaining = remaining.slice(commentEnd + 2).trimStart();
  }
  return remaining;
}

function writeStatementHead(query: string): string {
  return normalizeAuditQuery(stripLeadingSqlComments(query))
    .toLowerCase()
    .replace(/^with\b[\s\S]*\)\s+(?=(insert|update|delete|replace)\b)/, '');
}

function firstQueryToken(query: string): string {
  return writeStatementHead(query).split(' ', 1)[0] ?? '';
}

export function isWriteQuery(query: string): boolean {
  return writeOperations.has(firstQueryToken(query));
}

export function isAuditLogQuery(query: string): boolean {
  const normalized = writeStatementHead(query).replace(/["`\[\]]/g, '');
  const auditTable = '(?:[a-z_][\\w]*\\.)?audit_log\\b';
  return new RegExp(`^(insert(?:\\s+or\\s+\\w+)?\\s+into|replace\\s+into)\\s+${auditTable}`)
    .test(normalized)
    || new RegExp(`^update\\s+${auditTable}`).test(normalized)
    || new RegExp(`^delete\\s+from\\s+${auditTable}`).test(normalized);
}

function defaultActor(requestId?: string): string {
  return requestId ? 'http' : 'system';
}

export function createAuditLogObserver(
  db: AuditLogDatabase,
  options: AuditLogOptions = {},
): DbQueryObserver {
  return (query) => {
    if (!isWriteQuery(query) || isAuditLogQuery(query)) return;

    const requestId = currentDbRequestId();
    // Writes outside a request are the indexer's (2026-12-07: 3,328,931 of 3,329,280 rows, 1.1 GB of a 7.5 GB db,
    // read by nobody, and one extra INSERT per indexed row). Who changed what over HTTP/MCP is what an audit is for.
    if (!requestId && !options.actor && !(options.includeSystem ?? process.env.ORACLE_AUDIT_SYSTEM === '1')) return;
    db.insert(auditLog).values({
      who: options.actor?.() ?? defaultActor(requestId),
      what: normalizeAuditQuery(query),
      when: options.now?.() ?? Date.now(),
      requestId,
      // '*' = written inside an all-spaces read (Everything); no single space's page shows it, the admin's all-spaces read does.
      tenantId: allSpacesActive() ? '*' : activeTenantId(),
    }).run();
  };
}
