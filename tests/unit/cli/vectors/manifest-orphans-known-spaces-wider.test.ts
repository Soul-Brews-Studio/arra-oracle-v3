// #3388: a `<model>@<space>` row is a space's old row when the server knows the space at all: by a member token, by a trace,
// or by an id in the token / API-key / private-space settings, not only by a document or a tenants row.
import { expect, test } from 'bun:test';
import { runManifestOrphans } from '@/cli/commands/vectors-manifest-orphans.ts';
import { orphanWorld } from './manifest-orphans-kit.ts';

const value = () => ['made', 'up', 'value'].join('-'); // not a real credential
function world() {
  const w = orphanWorld();
  w.db.exec('CREATE TABLE member_tokens (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL); CREATE TABLE trace_log (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL);');
  w.db.prepare('INSERT INTO member_tokens VALUES (?, ?)').run('t1', 'Birch');
  w.db.prepare('INSERT INTO trace_log VALUES (?, ?)').run('tr1', 'elm');
  for (const space of ['birch', 'elm', 'oak', 'pine', 'vault', 'nobody']) w.row(`m@${space}`, 'x1');
  return w;
}
const env = () => ({ ORACLE_TENANT_TOKENS: `oak=${value()}`, ORACLE_TENANT_API_KEYS: `pine=${value()}`, ORACLE_PRIVATE_SPACES: 'vault' });

test('the five known spaces are counted with acme; the unknown tail is listed as a key of its own and left alone', () => {
  const w = world();
  const lines: string[] = [];
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: true, env: env(), log: (l) => lines.push(l) });
  expect(report.models).toEqual([{ key: 'm', legacyKey: 7, oldTenantKey: 1, moved: 8 }]);
  expect(w.live().filter((id) => id.startsWith('m@'))).toEqual(['m@nobody:x1']);
  expect(lines.some((l) => l.startsWith('m@nobody (not configured)'))).toBe(true);
});

test('with no settings and no such tables only the document spaces are known', () => {
  const w = orphanWorld();
  for (const space of ['oak', 'pine', 'vault']) w.row(`m@${space}`, 'x1');
  expect(runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: false, env: {} }).models).toEqual([{ key: 'm', legacyKey: 2, oldTenantKey: 1 }]);
});
