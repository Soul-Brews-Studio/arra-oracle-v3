/** The whole server on a scratch data dir, the writes that change something every space sees, and a count of what came of them. Call once per file. */
import { afterAll } from 'bun:test';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { mount } from '@tests/http/admin-surface/mounted.ts';

export const MASTER = 'made-up-master';
export const HOST = 'localhost:4000';
export const HOSTED = 'https://studio.buildwithoracle.com';
export const GIST = 'https://gist.github.com/zz/abcdef0123456789';
export type Headers_ = Record<string, string>;
export const OWN_PAGE: Headers_ = { 'sec-fetch-site': 'same-origin', origin: `http://${HOST}`, 'x-requested-with': 'arra-studio' };
export const login = (who: string): Headers_ => ({ 'tailscale-user-login': who, 'x-forwarded-for': '100.64.0.7' });
export const bearer = (token: string): Headers_ => ({ authorization: `Bearer ${token}` });
/** What a browser adds to a write that a page of `origin` sends to HOST. */
export const from = (origin: string): Headers_ => ({ origin, 'sec-fetch-site': origin.startsWith('http://localhost:') ? 'same-site' : 'cross-site' });

const item = { path: '/zz-made-up', label: 'ZZ' };
export const MENU: Array<[method: string, path: string, body?: unknown]> = [
  ['POST', 'menu', { ...item, path: '/zz-1' }], ['POST', 'menu/items', { ...item, path: '/zz-2' }], ['PUT', 'menu/1', { label: 'ZZ put' }], ['PATCH', 'menu/items/1', { label: 'ZZ patch' }],
  ['POST', 'menu/reorder', { items: [{ id: 1, position: 7 }] }], ['POST', 'menu/custom', { path: '/zz-3', label: 'ZZ' }], ['DELETE', 'menu/custom/zz-3'], ['POST', 'menu/layout', { layout: 'header' }],
  ['POST', 'menu/nav', { sections: [{ key: 'zz', label: 'ZZ', tabs: [{ label: 'ZZ', path: '/zz' }] }] }], ['POST', 'menu/source', { url: GIST }], ['POST', 'menu/reload'], ['DELETE', 'menu/source'],
  ['POST', 'menu/reset/1'], ['DELETE', 'menu/2'], ['DELETE', 'menu/items/1'], ['POST', 'menu/reset-all'],
];
export const TIERS: typeof MENU = [['PUT', 'tiers', { human_move: true }], ['PATCH', 'tiers/learning', { shared: true }], ['PATCH', 'tiers/memory', { remove: true }], ['POST', 'tiers/resolve', { dry_run: false }]];
export const TYPES: typeof MENU = [['PUT', 'content-types/zz-made-up', {}], ['PUT', 'content-types/decision', { enabled: false }]];
export const WRITES = [...MENU, ...TIERS, ...TYPES];

export async function serverWide(env: Record<string, string | undefined> = {}) {
  const { serve } = await mount(env);
  const { sqlite } = await import('@/db/index.ts');
  const now = Date.now();
  for (const id of [1, 2]) sqlite.prepare("INSERT OR IGNORE INTO menu_items (id, tenant_id, path, label, group_key, position, enabled, access, source, scope, created_at, updated_at) VALUES (?, 'default', ?, ?, 'main', 1, 1, 'public', 'custom', 'main', ?, ?)").run(id, `/zz-row-${id}`, `row ${id}`, now, now);
  sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, tier) VALUES ('zz-note', 'default', 'learning', 'ψ/memory/learnings/zz.md', '[]', 1, 1, 1, 'inbox')").run();
  let fetched = 0;
  const real = globalThis.fetch;
  globalThis.fetch = Object.assign(async () => { fetched += 1; return Response.json({ items: [] }); }, real) as typeof fetch;
  afterAll(() => { globalThis.fetch = real; });
  const send = async (method: string, path: string, headers: Headers_ = {}, body?: unknown) => {
    const res = await serve(new Request(`http://${headers.host ?? HOST}/api/v1/${path}`, { method, headers: { 'x-arra-peer-ip': '127.0.0.1', host: HOST, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
    const text = await res.text();
    return { status: res.status, text, headers: res.headers };
  };
  const dir = process.env.ORACLE_DATA_DIR!;
  const files = () => (existsSync(dir) ? (readdirSync(dir, { recursive: true }) as string[]).filter((f) => /menu|content-types/.test(f)).map((f) => [f, statSync(join(dir, f)).size]) : []);
  /** Rows, settings, files and outside calls: equal before and after means nothing came of it. */
  const state = () => JSON.stringify([sqlite.query('SELECT * FROM menu_items ORDER BY id').all(), sqlite.query("SELECT key, value FROM settings WHERE key LIKE '%menu%' OR key LIKE 'studio%' OR key LIKE 'memory%' OR key LIKE '%auth%' OR key LIKE '%locale%' ORDER BY key").all(),
    sqlite.query('SELECT id, tier FROM oracle_documents').all(), files().sort(), fetched]);
  return { send, state, fetched: () => fetched, sqlite };
}
