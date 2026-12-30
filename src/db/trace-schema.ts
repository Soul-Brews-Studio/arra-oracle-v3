import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

/**
 * trace_log (moved out of schema.ts, which is at its 250-line limit; schema.ts re-exports it).
 * `created_by` (#3374, migration 0060): NULL = core, a person, REST or MCP (every trace before it too);
 * 'plugin:<name>' = written by host.traces only. createTrace never sets it, so no HTTP body or MCP argument can.
 */
export const traceLog = sqliteTable('trace_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  traceId: text('trace_id').unique().notNull(),
  tenantId: text('tenant_id').default('default').notNull(),
  query: text('query').notNull(),
  queryType: text('query_type').default('general'),
  foundFiles: text('found_files'),
  foundCommits: text('found_commits'),
  foundIssues: text('found_issues'),
  foundRetrospectives: text('found_retrospectives'),
  foundLearnings: text('found_learnings'),
  foundResonance: text('found_resonance'),
  fileCount: integer('file_count').default(0),
  commitCount: integer('commit_count').default(0),
  issueCount: integer('issue_count').default(0),
  depth: integer('depth').default(0),
  parentTraceId: text('parent_trace_id'),
  childTraceIds: text('child_trace_ids').default('[]'),
  prevTraceId: text('prev_trace_id'),
  nextTraceId: text('next_trace_id'),
  project: text('project'),
  scope: text('scope').default('project'),
  sessionId: text('session_id'),
  createdBy: text('created_by'),
  agentCount: integer('agent_count').default(1),
  durationMs: integer('duration_ms'),
  status: text('status').default('raw'),
  awakening: text('awakening'),
  distilledToId: text('distilled_to_id'),
  distilledAt: integer('distilled_at'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  index('idx_trace_query').on(table.query),
  index('idx_trace_project').on(table.project),
  index('idx_trace_tenant').on(table.tenantId),
  index('idx_trace_status').on(table.status),
  index('idx_trace_parent').on(table.parentTraceId),
  index('idx_trace_prev').on(table.prevTraceId),
  index('idx_trace_next').on(table.nextTraceId),
  index('idx_trace_created').on(table.createdAt),
  index('idx_trace_tenant_session').on(table.tenantId, table.sessionId),
  uniqueIndex('idx_trace_owned_session').on(table.tenantId, table.sessionId).where(sql`created_by IS NOT NULL`),
]);
