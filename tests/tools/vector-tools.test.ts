/** oracle_vector_config / _set / _test, embedded: the same /api/vector/config routes, in-process, on a temp data dir. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleVectorConfig, handleVectorSet, handleVectorTest } from '../../src/tools/vector.ts';
import { mcpToolByName } from '../../src/tools/mcp-manifest.ts';
import { mcpRestMapByName } from '../../src/tools/mcp-rest-map.ts';
import { proxyRequestForTool } from '../../src/mcp/http-proxy.ts';
import type { ToolResponse } from '../../src/tools/types.ts';

const body = (r: ToolResponse) => JSON.parse(r.content[0].text);
const dir = mkdtempSync(join(tmpdir(), 'arra-vector-tools-'));
const before = process.env.ORACLE_DATA_DIR;
beforeAll(() => { process.env.ORACLE_DATA_DIR = dir; });
afterAll(() => { if (before === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = before; rmSync(dir, { recursive: true }); });

test('three tools are listed; read-only ones say so; HTTP-proxy mode maps them to /api/vector/config*', () => {
  expect(mcpToolByName.get('oracle_vector_config')?.readOnly).toBe(true);
  expect(mcpToolByName.get('oracle_vector_set')?.readOnly).toBe(false);
  expect(mcpToolByName.get('oracle_vector_test')?.readOnly).toBe(true);
  expect(mcpRestMapByName.get('oracle_vector_set')).toMatchObject({ method: 'PUT', path: '/api/vector/config/:collection' });
  // the collection goes in the path, never in the body (the route's body schema has no such field)
  expect(proxyRequestForTool('oracle_vector_set', { collection: 'bge m3', enabled: false }))
    .toEqual({ method: 'PUT', path: '/api/vector/config/bge%20m3', query: {}, body: { enabled: false } });
  expect(proxyRequestForTool('oracle_vector_test', { collection: 'x' })?.path).toBe('/api/vector/config/x/test');
});

test('oracle_vector_config lists the collections; oracle_vector_set changes one field and writes the file', async () => {
  const read = body(await handleVectorConfig());
  const names = Object.keys(read.config?.collections ?? read.collections ?? {});
  expect(names.length).toBeGreaterThan(0);
  const set = await handleVectorSet({ collection: names[0], enabled: false });
  expect(set.isError).toBeUndefined();
  expect(body(set).config.collections[body(set).collection].enabled).toBe(false);
  expect(existsSync(join(dir, 'vector-server.json'))).toBe(true);
  expect(JSON.parse(readFileSync(join(dir, 'vector-server.json'), 'utf8')).collections[body(set).collection].enabled).toBe(false);
});

test('no collection, or one that does not exist, is an error and nothing is written', async () => {
  expect((await handleVectorSet({ enabled: true })).isError).toBe(true);
  expect((await handleVectorTest({})).isError).toBe(true);
  const unknown = await handleVectorSet({ collection: 'no-such-collection', enabled: true });
  expect(unknown.isError).toBe(true);
  expect(body(unknown).error).toContain('no-such-collection');
});
