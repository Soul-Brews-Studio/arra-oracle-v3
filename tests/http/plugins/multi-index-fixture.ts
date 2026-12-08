/**
 * Stand-ins for several plugin indexes: each `serve()` is a Bun.serve on a free loopback port that answers `body`
 * (or whatever `handler` returns) and records every request's Authorization header. ORACLE_DATA_DIR is a temp dir and
 * ORACLE_PLUGIN_INDEX is cleared, so the real ~/.arra-oracle-v2 and the real default index are never touched.
 */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { forgetIndexMemo, indexCachePath } from '@/catalog/available.ts';
import { setDefaultIndexUrl } from '@/catalog/index-sources.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import availableList from '@/routes/plugins/available-list.ts';
import indexesAdd from '@/routes/plugins/indexes-add.ts';
import indexesDefault from '@/routes/plugins/indexes-default.ts';
import indexesList from '@/routes/plugins/indexes-list.ts';
import indexesRemove from '@/routes/plugins/indexes-remove.ts';

export const plug = (name: string, repo = `acme/${name}`) => ({ name, repo, provides: ['mcp'], description: `${name} plugin` });
export const indexOf = (...plugins: Array<ReturnType<typeof plug>>) => ({ version: 1, plugins });

export interface FakeServer {
  url: string;
  hits: { count: number; auth: Array<string | null> };
  set(body: unknown, status?: number): void;
  down(): void;
}

export function multiIndexEnv() {
  const before = { index: process.env.ORACLE_PLUGIN_INDEX, data: process.env.ORACLE_DATA_DIR };
  const dataDir = mkdtempSync(join(tmpdir(), 'arra-multi-index-'));
  process.env.ORACLE_DATA_DIR = dataDir;
  delete process.env.ORACLE_PLUGIN_INDEX;
  configureInstalledPlugins([]);
  forgetIndexMemo();
  const stops: Array<() => void> = [];
  const app = new Elysia().use(availableList).use(indexesList).use(indexesAdd).use(indexesRemove).use(indexesDefault);
  return {
    dataDir,
    serve(initial: unknown, handler?: (req: Request) => Response | Promise<Response>): FakeServer {
      let body = initial;
      let status = 200;
      const hits: FakeServer['hits'] = { count: 0, auth: [] };
      const server = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch(req) {
          hits.count += 1;
          hits.auth.push(req.headers.get('authorization'));
          if (handler) return handler(req);
          return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
        },
      });
      let stopped = false;
      const down = () => { if (!stopped) { stopped = true; void server.stop(true); } };
      stops.push(down);
      return { url: `http://127.0.0.1:${server.port}/index.json`, hits, set(next, nextStatus = 200) { body = next; status = nextStatus; }, down };
    },
    writeIndexes(config: unknown) { writeFileSync(join(dataDir, 'plugin-indexes.json'), JSON.stringify(config)); },
    /** Between tests: no disk copy, no failure memo. */
    fresh() { forgetIndexMemo(); if (existsSync(indexCachePath())) rmSync(indexCachePath()); },
    async call(method: string, path: string, body?: unknown) {
      const res = await app.handle(new Request(`http://arra.local${path}`, {
        method,
        ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      }));
      return { status: res.status, json: await res.json() as any };
    },
    get(path = '/api/plugins/available') { return this.call('GET', path); },
    restore() {
      stops.forEach((stop) => stop());
      setDefaultIndexUrl(null);
      if (before.index === undefined) delete process.env.ORACLE_PLUGIN_INDEX; else process.env.ORACLE_PLUGIN_INDEX = before.index;
      if (before.data === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = before.data;
      forgetIndexMemo();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}
