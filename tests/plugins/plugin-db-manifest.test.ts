import { describe, expect, test } from 'bun:test';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';

const base = { name: 'notes-box', version: '1.0.0', entry: './index.ts' };
const parse = (db: unknown) => normalizeUnifiedPluginManifest({ ...base, db });

describe('plugin.json db block (#3132)', () => {
  test('a valid block passes through; a manifest without one is unchanged', () => {
    const db = { migrations: './migrations', tables: ['notes_box_items'] };
    expect(parse(db).db).toEqual(db);
    expect(normalizeUnifiedPluginManifest(base).db).toBeUndefined();
    expect(parse({ migrations: 'm', tables: ['forum_threads'], adopts: ['forum_threads'] }).db?.adopts).toEqual(['forum_threads']);
  });

  test.each([
    ['not an object', 'x', 'db must be an object'],
    ['no migrations', { tables: [] }, 'db.migrations must be a path string'],
    ['absolute migrations', { migrations: '/etc', tables: [] }, 'relative path inside the plugin directory'],
    ['escaping migrations', { migrations: '../up', tables: [] }, 'relative path inside the plugin directory'],
    ['tables missing', { migrations: 'm' }, 'db.tables must be an array'],
    ['bad table name', { migrations: 'm', tables: ['Bad-Name'] }, 'db.tables entries must match'],
    ['repeated table', { migrations: 'm', tables: ['notes_box_a', 'notes_box_a'] }, 'must not repeat'],
    ['adopts outside tables', { migrations: 'm', tables: ['notes_box_a'], adopts: ['forum_threads'] }, 'must also be listed in db.tables'],
    ['new table without the plugin prefix', { migrations: 'm', tables: ['oracle_documents'] }, 'must be named notes_box_*'],
  ])('%s is refused', (_label, db, message) => {
    expect(() => parse(db)).toThrow(message);
  });
});
