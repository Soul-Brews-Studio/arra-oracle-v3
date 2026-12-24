// GET /api/oracles' two aggregates: who was active in the window, and documents per project. The project one groups
// every row of oracle_documents (count DISTINCT type, max created_at): 26 s on a cold 524k-document index, on the
// server thread, so the Studio's HTML, pings and every other request waited behind it after each restart
// (2026-12-07: /map took 15 s and the badge said offline). It runs on the count worker now (src/db/cached-inventory.ts).
import type { Database } from 'bun:sqlite';
import { openRows } from '@/indexer/closed-notes.ts';

export interface OracleActivity {
  identities: Array<{ oracle_name: string; source: string; last_seen: string | number | null; actions: number }>;
  projects: Array<{ project: string; docs: number; types: number; last_indexed: string | number | null }>;
}

/** The forum is a plugin now (arra-forum, #3148): its two tables exist when core's journal made them and nobody dropped them. */
function hasForumTables(db: Database): boolean {
  const has = (name: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
  return has('forum_threads') && has('forum_messages');
}

export function readOracleActivity(db: Database, tenantId: string | undefined, hours: number, now = Date.now()): OracleActivity {
  const cutoff = now - hours * 3600_000;
  const where = tenantId ? 'AND tenant_id = ?' : '';
  const forumWhere = tenantId ? 'AND forum_threads.tenant_id = ?' : '';
  const tenantArg = tenantId ? [tenantId] : [];
  // One block per source, each with the values its `?`s take, so a source that is absent drops its block and its binds together.
  const blocks: Array<{ sql: string; args: Array<string | number> }> = [];
  if (hasForumTables(db)) {
    blocks.push({
      sql: `SELECT author as oracle_name, 'forum' as source, max(forum_messages.created_at) as last_seen, count(*) as actions
        FROM forum_messages
        LEFT JOIN forum_threads ON forum_threads.id = forum_messages.thread_id
        WHERE author IS NOT NULL AND forum_messages.created_at > ? ${forumWhere}
        GROUP BY author`,
      args: [cutoff, ...tenantArg],
    });
  }
  blocks.push({
    sql: `SELECT COALESCE(session_id, 'unknown') as oracle_name, 'trace' as source, max(created_at) as last_seen, count(*) as actions
        FROM trace_log WHERE created_at > ? ${where}
        GROUP BY session_id`,
    args: [cutoff, ...tenantArg],
  }, {
    sql: `SELECT COALESCE(source, project, 'unknown') as oracle_name, 'learn' as source, max(created_at) as last_seen, count(*) as actions
        FROM learn_log WHERE created_at > ? ${where}
        GROUP BY COALESCE(source, project)`,
    args: [cutoff, ...tenantArg],
  });
  const identities = db.prepare(`
    SELECT oracle_name, source, max(last_seen) as last_seen, sum(actions) as actions
    FROM (
      ${blocks.map((block) => block.sql).join('\n      UNION ALL\n      ')}
    )
    WHERE oracle_name IS NOT NULL AND oracle_name != 'unknown'
    GROUP BY oracle_name
    ORDER BY last_seen DESC
  `).all(...blocks.flatMap((block) => block.args)) as OracleActivity['identities'];
  const projects = db.prepare(`
    SELECT project, count(*) as docs, count(DISTINCT type) as types, max(created_at) as last_indexed
    FROM oracle_documents
    WHERE project IS NOT NULL ${where}${openRows(db, 'oracle_documents')}
    GROUP BY project
    ORDER BY last_indexed DESC
  `).all(...tenantArg) as OracleActivity['projects'];
  return { identities, projects };
}
