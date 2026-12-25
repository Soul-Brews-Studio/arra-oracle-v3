/** host.log, host.tenant, host.menu, host.plugin: the small members. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let members: typeof import('@/plugins/sdk/members.ts');
beforeAll(async () => { env = await openSdkTestDb(); members = await import('@/plugins/sdk/members.ts'); });
afterAll(() => env.close());

describe('host.log', () => {
  test('tags the plugin and the request id, and carries fields', async () => {
    const { requestIdFor } = await import('@/middleware/correlation.ts');
    const lines: string[] = [];
    const request = new Request('http://local/x', { headers: { 'X-Request-Id': 'req-77' } });
    const log = members.createHostLog('probe', request, (level, line) => lines.push(`${level} ${line}`));
    log.info('hello', { n: 1 }); log.warn('careful'); log.error('bad');
    expect(requestIdFor(request)).toBe('req-77');
    expect(lines).toEqual(['info [plugin:probe] [req-77] hello {"n":1}', 'warn [plugin:probe] [req-77] careful', 'error [plugin:probe] [req-77] bad']);
  });

  test('outside a request the id is "-"', () => {
    const lines: string[] = [];
    members.createHostLog('probe', undefined, (_level, line) => lines.push(line)).info('x');
    expect(lines).toEqual(['[plugin:probe] [-] x']);
  });
});

describe('host.tenant', () => {
  test('the active tenant, its SQL clause, and its data path', async () => {
    const { runWithTenant } = await import('@/middleware/tenant.ts');
    const tenant = members.createHostTenant();
    expect(tenant.id()).toBe('default');
    expect(tenant.where('d')).toEqual({ clause: 'AND d.tenant_id = ?', params: ['default'] });
    runWithTenant('acme', () => {
      expect(tenant.id()).toBe('acme');
      expect(tenant.where('x')).toEqual({ clause: 'AND x.tenant_id = ?', params: ['acme'] });
      expect(tenant.dataPath('/data/oracle.db')).toBe('/data/tenants/acme/oracle.db');
    });
  });
});

describe('host.plugin and host.settings', () => {
  test('dataDir is under the oracle data dir, created on first read only', () => {
    const plugin = members.createHostPlugin({ name: 'dd', version: '1.2.3', dir: '/somewhere' });
    const dir = `${process.env.ORACLE_DATA_DIR}/plugins/dd`;
    expect(fs.existsSync(dir)).toBe(false);
    expect(plugin).toMatchObject({ name: 'dd', version: '1.2.3', dir: '/somewhere' });
    expect(plugin.dataDir).toBe(dir);
    expect(fs.existsSync(dir)).toBe(true);
  });

  test('settings keep JSON, are scoped per plugin, and null deletes', () => {
    const a = members.createHostSettings('a'); const b = members.createHostSettings('b');
    a.set('k', { n: [1, 2] }); b.set('k', 'other');
    expect(a.get('k')).toEqual({ n: [1, 2] });
    expect(b.get('k')).toBe('other');
    a.set('k', null);
    expect(a.get('k')).toBeNull();
    expect(b.get('k')).toBe('other');
    expect(a.get('never-set')).toBeNull();
  });
});

describe('host.menu', () => {
  test('get returns the menu the tool returns; set needs write, then saves through the same rules', async () => {
    const { handleMenu } = await import('@/tools/menu.ts');
    const readOnly = members.createHostMenu('m', false);
    const menu = await readOnly.get() as { sections: Array<{ key: string; label: string; tabs: unknown[] }> };
    expect(menu).toEqual(JSON.parse((await handleMenu()).content[0].text));
    await expect(readOnly.set(menu.sections)).rejects.toThrow('"write": ["menu"]');

    const writer = members.createHostMenu('m', true);
    await expect(writer.set([{ key: 'Bad Key', label: '', tabs: [] }])).rejects.toBeDefined(); // the route's own rules refuse it
    const saved = await writer.set(menu.sections.slice(0, 1)) as { sections?: unknown[] };
    expect(saved).toBeDefined();
    expect(((await writer.get()) as { sections: unknown[] }).sections).toHaveLength(1);
  });
});
