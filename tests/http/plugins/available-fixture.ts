/**
 * A stand-in plugin index for the available-* tests: Bun.serve on a free loopback port serving whatever `body` is now,
 * counting each request, with ORACLE_PLUGIN_INDEX and ORACLE_DATA_DIR pointed at it and at a temp dir (never the real
 * ~/.arra-oracle-v2). `down()` stops the server so the URL becomes unreachable; `restore()` puts the env back.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { forgetIndexMemo } from '@/catalog/available.ts';

export const INDEX = {
  version: 1,
  plugins: [
    { name: 'embed-ollama', repo: 'acme/arra-embed-ollama', provides: ['embedder'], description: 'Embeddings from a local Ollama', minArra: '26.12.0' },
    { name: 'solar-panels', repo: 'acme/arra-solar', provides: ['page', 'mcp'], description: 'Solar site planner' },
    { name: 'notes-cli', repo: 'acme/arra-notes', provides: ['cli'], description: 'Notes from the shell' },
  ],
};

export function fakeIndex(initial: unknown = INDEX) {
  let body: unknown = initial;
  let status = 200;
  const hits = { count: 0 };
  const dataDir = mkdtempSync(join(tmpdir(), 'arra-index-data-'));
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch() {
      hits.count += 1;
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    },
  });
  const before = { index: process.env.ORACLE_PLUGIN_INDEX, data: process.env.ORACLE_DATA_DIR };
  process.env.ORACLE_PLUGIN_INDEX = `http://127.0.0.1:${server.port}/index.json`;
  process.env.ORACLE_DATA_DIR = dataDir;
  forgetIndexMemo();
  let stopped = false;
  const down = () => { if (!stopped) { stopped = true; void server.stop(true); } };
  return {
    hits,
    dataDir,
    url: process.env.ORACLE_PLUGIN_INDEX,
    set(next: unknown, nextStatus = 200) { body = next; status = nextStatus; },
    down,
    restore() {
      down();
      if (before.index === undefined) delete process.env.ORACLE_PLUGIN_INDEX; else process.env.ORACLE_PLUGIN_INDEX = before.index;
      if (before.data === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = before.data;
      forgetIndexMemo();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}
