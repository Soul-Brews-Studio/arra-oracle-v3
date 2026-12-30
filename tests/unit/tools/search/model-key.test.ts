/**
 * #3175: `oracle_search { model }` takes any configured collection key plus "multi", checked when the call arrives.
 * The tool definition no longer carries a fixed enum, and an unknown key is refused with the list of known ones.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDatabase } from '@/db/index.ts';
import type { DatabaseConnection } from '@/db/create.ts';
import { configPath, generateDefaultConfig, writeVectorConfig } from '@/vector/config.ts';
import { searchToolDef } from '@/tools/search/definition.ts';
import { checkSearchModel } from '@/tools/search/model.ts';
import { handleSearch } from '@/tools/search.ts';
import type { ToolContext } from '@/tools/types.ts';

let dir = '';
let conn: DatabaseConnection | null = null;
const saved = { dir: process.env.ORACLE_DATA_DIR, vector: process.env.ORACLE_VECTOR_ENABLED };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'arra-search-model-'));
  process.env.ORACLE_DATA_DIR = dir;
  const cfg = generateDefaultConfig();
  cfg.collections['gemma-ane'] = { ...cfg.collections['bge-m3'], collection: 'oracle_knowledge_gemma_ane', model: 'gemma-ane', primary: false };
  writeVectorConfig(cfg, configPath(dir));
});
afterEach(() => {
  conn?.storage.close(); conn = null;
  rmSync(dir, { recursive: true, force: true });
  if (saved.dir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.dir;
  if (saved.vector === undefined) delete process.env.ORACLE_VECTOR_ENABLED; else process.env.ORACLE_VECTOR_ENABLED = saved.vector;
});

function ctx(): ToolContext {
  conn = createDatabase(join(dir, 'oracle.db'));
  return { db: conn.db, sqlite: conn.sqlite, repoRoot: dir, vectorStore: {} as any, vectorStatus: 'connected', version: 'test' };
}

describe('oracle_search model', () => {
  test('the definition has no fixed enum, and says the default is the primary collection', () => {
    const model = (searchToolDef.inputSchema.properties as Record<string, { enum?: string[]; description?: string }>).model;
    expect(model.enum).toBeUndefined();
    expect(model.description).toContain('primary');
  });

  test('a configured collection key, "multi" and no model all pass', () => {
    expect(checkSearchModel('gemma-ane')).toBe('gemma-ane');
    expect(checkSearchModel('bge-m3')).toBe('bge-m3');
    expect(checkSearchModel('multi')).toBe('multi');
    expect(checkSearchModel(undefined)).toBeUndefined();
  });

  test('an unknown key is refused, and the error lists the known keys', () => {
    expect(() => checkSearchModel('nope')).toThrow(/Unknown model: nope\. Known models: bge-m3, .*gemma-ane, multi$/);
  });

  test('oracle_search { model: "gemma-ane" } passes validation; an unknown key is refused with the list', async () => {
    process.env.ORACLE_VECTOR_ENABLED = '0';
    const res = await handleSearch(ctx(), { query: 'needle', mode: 'fts', model: 'gemma-ane' });
    expect(JSON.parse(res.content[0].text).results).toEqual([]);
    await expect(handleSearch(ctx(), { query: 'needle', mode: 'fts', model: 'nope' })).rejects.toThrow(/Unknown model: nope\. Known models: .*gemma-ane/);
  });
});
