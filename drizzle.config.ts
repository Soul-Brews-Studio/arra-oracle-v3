import { defineConfig } from 'drizzle-kit';
import os from 'os';
import path from 'path';
import { resolveDataDir } from './src/config/data-dir.ts';

// The database the server opens: one resolver for both (#3457)
const DB_PATH = process.env.ORACLE_DB_PATH?.trim()
  || path.join(resolveDataDir({ env: process.env, home: os.homedir() }).dir, 'oracle.db');

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/drizzle-schema.ts',
  out: './src/db/migrations',
  dbCredentials: {
    url: DB_PATH,
  },
  // Every table of src/db (tests/build/drizzle-tables-filter.test.ts); oracle_fts is virtual and stays out
  tablesFilter: [
    'oracle_documents',
    'tenants',
    'oracle_entity_links',
    'oracle_pointer_index',
    'oracle_memories',
    'indexing_status',
    'indexing_jobs',
    'vector_index_manifest',
    'search_log',
    'consult_log',
    'learn_log',
    'document_access',
    'trace_log',      // Issue #17
    'supersede_log',  // Issue #18
    'activity_log',   // User activity tracking
    'settings',       // Auth & app settings
    'menu_items',     // Studio navigation (seeded from route detail.menu)
    'audit_log',      // Query write audit trail
    'export_jobs',    // Export run history
    'plugin_metadata', // Server-side plugin registrations
    'plugin_tables',   // Table ownership per plugin (#3132)
    'member_tokens',
    'member_invites',
    'member_blocks',
    'private_vector_todo',
    'node_field',
    'oracle_document_content',
    'oracle_text_fingerprint',
    'oracle_thai_entities',
    'oracle_thai_segments',
  ],
});
