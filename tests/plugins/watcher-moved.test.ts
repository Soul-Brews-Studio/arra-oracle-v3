// #3145: the ψ/learn file watcher is the arra-watcher plugin now. With it not installed the old paths answer the moved hint, never
// a crash and never a watcher started by core; the code core still shares with the indexer daemon is still here.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOVED } from '@/catalog/moved.ts';
import { get, movedApp } from '../http/moved/fixture.ts';

const SRC = join(import.meta.dir, '../../src');
let ctx: Awaited<ReturnType<typeof movedApp>>;
beforeAll(async () => { ctx = await movedApp(false); });
afterAll(() => ctx.cleanup());

describe('plugin not installed', () => {
  test.each(['/api/watcher/status', '/api/v1/watcher/status', '/api/watcher/nope'])('GET %s is a 404 that names the plugin and the repo', async (path) => {
    const res = await get(ctx.app, path);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: 'moved to plugin', plugin: 'arra-watcher', repo: 'Soul-Brews-Studio/arra-watcher' });
  });

  test.each(['start', 'stop'])('POST /api/watcher/%s is a 404 too: nothing in core starts a watcher', async (action) => {
    const res = await ctx.app.handle(new Request(`http://local.test/api/watcher/${action}`, { method: 'POST' }));
    expect(res.status).toBe(404);
    expect((await res.json() as { plugin: string }).plugin).toBe('arra-watcher');
  });

  test('the table entry is the one the README of the plugin names', () => {
    expect(MOVED['arra-watcher']).toEqual({ repo: 'Soul-Brews-Studio/arra-watcher', paths: ['/api/watcher'] });
  });
});

describe('what left and what stayed in core', () => {
  test('the service, the routes and the extension are gone, and server.ts no longer starts or stops a watcher', () => {
    for (const gone of ['services/file-watcher.ts', 'routes/watcher', 'extensions/watcher']) expect(existsSync(join(SRC, gone))).toBe(false);
    const server = readFileSync(join(SRC, 'server.ts'), 'utf8');
    expect(server).not.toContain('fileWatcherService');
    expect(server).not.toContain('ORACLE_FILE_WATCHER');
  });

  test('the files core still shares stay; the indexer daemon\'s learn-watcher and its watch-utils left with the daemon (#3141, arra-watcher owns the folder)', () => {
    for (const kept of ['indexer/learn-doc-source.ts', 'indexer/jobs.ts']) expect(existsSync(join(SRC, kept))).toBe(true);
    for (const gone of ['indexer/watch-utils.ts', 'indexer/learn-watcher.ts', 'indexer/daemon.ts']) expect(existsSync(join(SRC, gone))).toBe(false);
  });
});
