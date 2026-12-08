/** #3132 and #3133 together: a plugin that migrated its own tables writes them through host.db, and nothing else. */
import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setHostDbConnection } from '@/plugins/sdk/db.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { count, openCoreDb, writeDbPlugin } from '../_plugin-db-fixture.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-sdk-owned-'));
afterAll(() => { setHostDbConnection(null); rmSync(tmp, { recursive: true, force: true }); });

const ENTRY = `
export function add(ctx) { return { ok: true, body: ctx.host.db.run("INSERT INTO notes_box_items (body) VALUES (?)", [ctx.body.text]) }; }
export function list(ctx) { return { ok: true, body: ctx.host.db.all("SELECT body FROM notes_box_items ORDER BY id") }; }
export function wipeCore(ctx) { try { ctx.host.db.run("DELETE FROM oracle_documents"); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } }
`;

describe('host.db and plugin-owned tables', () => {
  test('writes the table its migrations created; a core table is refused; a read-only plugin cannot write its own table', async () => {
    const dir = mkdtempSync(join(tmp, 'a-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    setHostDbConnection(sqlite as never);
    const plugins = join(dir, 'plugins');
    const pluginDir = writeDbPlugin(plugins, 'notes-box', {
      tables: ['notes_box_items'],
      migrations: { '0000_items': 'CREATE TABLE IF NOT EXISTS notes_box_items (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, body text NOT NULL);' },
      entry: ENTRY,
    });
    const manifest = JSON.parse(readFileSync(join(pluginDir, 'plugin.json'), 'utf8'));
    Object.assign(manifest, { host: { needs: ['db'], write: ['db'] }, sdk: '^0.3.0' });
    manifest.mcpTools = ['add', 'list', 'wipeCore'].map((handler) => ({ name: `nb_${handler.toLowerCase()}`, description: 't', inputSchema: {}, handler }));
    writeFileSync(join(pluginDir, 'plugin.json'), JSON.stringify(manifest));

    const runtime = await loadUnifiedPlugins({ dirs: [plugins], db: { sqlite, migrate: true }, warn: () => {} });
    await runtime.init();
    expect(runtime.pluginStatuses()).toEqual([{ name: 'notes-box', status: 'ok' }]);

    expect(await runtime.callMcpTool('nb_add', { text: 'first' })).toMatchObject({ ok: true, body: { changes: 1 } });
    expect(await runtime.callMcpTool('nb_list')).toEqual({ ok: true, body: [{ body: 'first' }] });
    sqlite.prepare("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('d', 'learning', 'x', '[]', 1, 1, 1)").run();
    const refused = await runtime.callMcpTool('nb_wipecore') as { ok: boolean; error: string };
    expect(refused.ok).toBe(false);
    expect(refused.error).toContain('"oracle_documents", which this plugin does not own');
    expect(count(sqlite, 'oracle_documents')).toBe(1);

    manifest.host.write = []; // same plugin, write not declared
    writeFileSync(join(pluginDir, 'plugin.json'), JSON.stringify(manifest));
    const readOnly = await loadUnifiedPlugins({ dirs: [plugins], db: { sqlite, migrate: false }, warn: () => {} });
    expect(await readOnly.callMcpTool('nb_add', { text: 'second' })).toMatchObject({ ok: false, error: expect.stringContaining('cannot write') });
    expect(count(sqlite, 'notes_box_items')).toBe(1);
  });
});
