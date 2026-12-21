/** #3178: oracle_vector_set takes queryEmbedderService next to embedderService and saves it as the collection's queryService. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleVectorConfig, handleVectorSet, vectorSetToolDef } from '@/tools/vector.ts';
import { KNOWN_DIMS } from '@/vector/known-dims.ts';
import type { ToolResponse } from '@/tools/types.ts';
import { fakeEmbedder } from '@tests/helpers/fake-embedder.ts';

const body = (r: ToolResponse) => JSON.parse(r.content[0].text);
const dir = mkdtempSync(join(tmpdir(), 'arra-vector-query-embedder-tool-'));
const before = process.env.ORACLE_DATA_DIR;
const stops: Array<() => void> = [];
beforeAll(() => { process.env.ORACLE_DATA_DIR = dir; });
afterAll(() => { for (const stop of stops) stop(); if (before === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = before; rmSync(dir, { recursive: true, force: true }); });

test('oracle_vector_set queryEmbedderService sets and clears the query side of a collection', async () => {
  expect(Object.keys(vectorSetToolDef.inputSchema.properties)).toContain('queryEmbedderService');
  const config = body(await handleVectorConfig()).config;
  const [collection, current] = Object.entries(config.collections)[0] as [string, { model: string; embedder?: { dimensions?: number } }];
  const dimensions = current.embedder?.dimensions ?? KNOWN_DIMS[current.model] ?? 4;
  const near = fakeEmbedder({ dimensions, models: [{ name: current.model, dimensions }] });
  stops.push(near.stop);
  expect((await handleVectorSet({ embedderName: 'near', embedderEndpoint: near.endpoint, embedderModel: current.model })).isError).toBeUndefined();

  const chosen = await handleVectorSet({ collection, queryEmbedderService: 'near' });
  expect(chosen.isError, chosen.content[0].text).toBeUndefined();
  expect(body(chosen).config.collections[collection].embedder.queryService).toBe('near');

  const cleared = await handleVectorSet({ collection, queryEmbedderService: '' });
  expect(cleared.isError).toBeUndefined();
  expect(body(cleared).config.collections[collection].embedder?.queryService).toBeUndefined();
});
