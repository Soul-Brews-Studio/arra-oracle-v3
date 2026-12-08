/** oracle_vector_config / _set / _test drive the embedder registry: register, list, choose per collection, test, remove. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleVectorConfig, handleVectorSet, handleVectorTest, vectorSetToolDef, vectorTestToolDef } from '@/tools/vector.ts';
import { proxyRequestForTool } from '@/mcp/http-proxy.ts';
import type { ToolResponse } from '@/tools/types.ts';
import { fakeEmbedder } from '@tests/helpers/fake-embedder.ts';

const body = (r: ToolResponse) => JSON.parse(r.content[0].text);
const dir = mkdtempSync(join(tmpdir(), 'arra-vector-embedder-tools-'));
const before = process.env.ORACLE_DATA_DIR;
const fake = fakeEmbedder({ dimensions: 1024, models: [{ name: 'bge-m3', dimensions: 1024 }] });
beforeAll(() => { process.env.ORACLE_DATA_DIR = dir; });
afterAll(() => { fake.stop(); if (before === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = before; rmSync(dir, { recursive: true, force: true }); });

test('register, list, test, choose for a collection, then remove, all through the three tools', async () => {
  expect((await handleVectorSet({ embedderName: 'gpu', embedderEndpoint: 'ftp://nope' })).isError).toBe(true);
  expect(body(await handleVectorConfig()).embedders).toEqual([]);

  const added = await handleVectorSet({ embedderName: 'gpu', embedderEndpoint: fake.endpoint, embedderModel: 'bge-m3' });
  expect(added.isError).toBeUndefined();
  expect(body(added).embedder).toMatchObject({ name: 'gpu', endpoint: fake.endpoint, model: 'bge-m3', enabled: true });
  expect(body(await handleVectorConfig()).embedders.map((e: { name: string }) => e.name)).toEqual(['gpu']);

  const tested = await handleVectorTest({ embedderName: 'gpu' });
  expect(body(tested)).toMatchObject({ success: true, reachable: true, dimension: 1024, models: ['bge-m3'] });
  expect((await handleVectorTest({ embedderName: 'ghost' })).isError).toBe(true);

  const collection = Object.keys(body(await handleVectorConfig()).config.collections)[0];
  const chosen = await handleVectorSet({ collection, embedderService: 'gpu' });
  expect(chosen.isError).toBeUndefined();
  expect(body(chosen).config.collections[collection].embedder.service).toBe('gpu');
  const refused = await handleVectorSet({ collection, embedderService: 'ghost' });
  expect(refused.isError).toBe(true);
  expect(body(refused).error).toContain('"ghost"');

  expect((await handleVectorSet({ embedderName: 'gpu' })).isError).toBe(true); // neither endpoint nor remove
  const removed = await handleVectorSet({ embedderName: 'gpu', embedderRemove: true });
  expect(body(removed)).toMatchObject({ success: true, removed: 'gpu' });
  expect(body(await handleVectorConfig()).embedders).toEqual([]);
});

test('HTTP-proxy mode maps the embedder verbs to the embedder routes, and the collection verbs as before', () => {
  expect(proxyRequestForTool('oracle_vector_set', { embedderName: 'a b', embedderEndpoint: 'http://h:1', embedderModel: 'm' }))
    .toEqual({ method: 'POST', path: '/api/vector/embedders/register', query: {}, body: { name: 'a b', endpoint: 'http://h:1', model: 'm', enabled: undefined } });
  expect(proxyRequestForTool('oracle_vector_set', { embedderName: 'embed:x', embedderRemove: true }))
    .toEqual({ method: 'DELETE', path: '/api/vector/embedders/embed%3Ax', query: {}, body: undefined });
  expect(proxyRequestForTool('oracle_vector_test', { embedderName: 'gpu' })?.path).toBe('/api/vector/embedders/gpu/test');
  expect(proxyRequestForTool('oracle_vector_set', { collection: 'bge-m3', embedderService: 'gpu' }))
    .toEqual({ method: 'PUT', path: '/api/vector/config/bge-m3', query: {}, body: { embedderService: 'gpu' } });
  expect(proxyRequestForTool('oracle_vector_test', { collection: 'x' })?.path).toBe('/api/vector/config/x/test');
});

test('the tool definitions advertise the embedder arguments', () => {
  expect(Object.keys(vectorSetToolDef.inputSchema.properties)).toEqual(expect.arrayContaining(['embedderService', 'embedderName', 'embedderEndpoint', 'embedderRemove']));
  expect(Object.keys(vectorTestToolDef.inputSchema.properties)).toContain('embedderName');
});
