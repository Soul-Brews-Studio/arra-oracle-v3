import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ADOPTABLE_TABLES } from '@/plugins/plugin-db.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { count, openCoreDb, writeDbPlugin } from './_plugin-db-fixture.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-plugin-db-memories-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

/** The baseline the memory-tiers plugin ships (0021, 0026, 0033, 0034, 0036, 0037 as one IF NOT EXISTS file). */
const MEMORIES_ADOPT_SQL = `CREATE TABLE IF NOT EXISTS oracle_memories (
  id text PRIMARY KEY NOT NULL, content text NOT NULL, title text, tags text DEFAULT '[]' NOT NULL, source text,
  created_at integer NOT NULL, updated_at integer NOT NULL, tenant_id text DEFAULT 'default' NOT NULL, valid_from integer,
  valid_to integer, superseded_at integer, superseded_reason text, superseded_by text, tier text DEFAULT 'warm' NOT NULL,
  heat_score real DEFAULT 0 NOT NULL, usage_count integer DEFAULT 0 NOT NULL, last_accessed_at integer
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_memory_tenant_tier_heat ON oracle_memories (tenant_id, tier, heat_score);
`;
const SPEC = { tables: ['oracle_memories'], adopts: ['oracle_memories'], migrations: { '0000_adopt': MEMORIES_ADOPT_SQL } };

describe('a plugin adopts oracle_memories in place (#3149)', () => {
  test('oracle_memories is on the adoptable list', () => {
    expect(ADOPTABLE_TABLES.has('oracle_memories')).toBe(true);
    // oracle_entity_links belongs to the search stack and must never be adoptable by the memory plugin
    expect(ADOPTABLE_TABLES.has('oracle_entity_links')).toBe(false);
  });

  test('rows survive the adoption and the plugin owns the table afterwards', async () => {
    const dir = mkdtempSync(join(tmp, 'a-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    const now = Date.now();
    sqlite.prepare('INSERT INTO oracle_memories (id, content, created_at, updated_at) VALUES (?, ?, ?, ?)').run('mem_1', 'kept', now, now);
    const before = sqlite.prepare('SELECT * FROM oracle_memories').all();
    writeDbPlugin(join(dir, 'plugins'), 'memory-fixture', SPEC);

    const runtime = await loadUnifiedPlugins({ dirs: [join(dir, 'plugins')], db: { sqlite, migrate: true } });
    await runtime.init();

    expect(runtime.pluginStatuses()).toEqual([{ name: 'memory-fixture', status: 'ok' }]);
    expect(count(sqlite, 'oracle_memories')).toBe(1);
    expect(sqlite.prepare('SELECT * FROM oracle_memories').all()).toEqual(before);
    expect(sqlite.prepare('SELECT table_name, plugin FROM plugin_tables').all()).toEqual([{ table_name: 'oracle_memories', plugin: 'memory-fixture' }]);
  });

  test('adopting oracle_entity_links (search\'s table, 6 M rows) is refused', async () => {
    const dir = mkdtempSync(join(tmp, 'b-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    writeDbPlugin(join(dir, 'plugins'), 'greedy', { tables: ['oracle_entity_links'], adopts: ['oracle_entity_links'], migrations: { '0000_x': 'CREATE INDEX IF NOT EXISTS idx_greedy ON oracle_entity_links (id);' } });
    const runtime = await loadUnifiedPlugins({ dirs: [join(dir, 'plugins')], db: { sqlite, migrate: true } });
    await runtime.init();
    expect(runtime.pluginStatuses()[0]).toMatchObject({ status: 'degraded', error: 'db.adopts "oracle_entity_links" is not a core table a plugin may adopt' });
  });
});
