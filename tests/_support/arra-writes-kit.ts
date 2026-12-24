// The box of file-owner-kit.ts as a hub: a connected vault, a git repo that is not connected, one joined node, one hub it joined itself.
import fs from 'node:fs';
import { join } from 'node:path';
import { data, root as made, rows } from './file-owner-kit.ts';

fs.mkdirSync(made, { recursive: true });
const root = fs.realpathSync(made); // git names a repo by its real path
export const vault = join(root, 'vault'), stray = join(root, 'stray');
const git = (cwd: string, ...args: string[]) => {
  const run = Bun.spawnSync(['git', ...args], { cwd, stdout: 'pipe', stderr: 'pipe' });
  if (run.exitCode !== 0) throw new Error(`git ${args[0]}: ${run.stderr}`);
  return run.stdout.toString();
};
const NODE = { id: 'zz-node', label: 'zz', url: null, tokenHash: 'zz', joinedAt: '2026-01-01T00:00:00Z', expiresAt: null, lastSeenAt: null, lastIp: null, calls: 0, status: 'active' };
const HUB = { name: 'zz-hub', url: 'http://127.0.0.1:9', nodeId: 'zz', token: 'zz-node-token', joinedAt: '2026-01-01T00:00:00Z', expiresAt: null };
const state = (file: string) => { try { return fs.readFileSync(join(data, file), 'utf8'); } catch { return ''; } };

/** Every file as on the first day. Safe to call again: the repos keep their commits, `effects` compares. */
export function sowHub(): void {
  for (const dir of [vault, stray]) {
    if (fs.existsSync(dir)) continue;
    fs.mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-q', '-b', 'main'); git(dir, 'config', 'user.email', 't@example.com'); git(dir, 'config', 'user.name', 't');
    fs.writeFileSync(join(dir, 'a.md'), '# a\n'); git(dir, 'add', '.'); git(dir, 'commit', '-q', '-m', 'one');
  }
  fs.mkdirSync(data, { recursive: true });
  const write = (file: string, value: unknown) => fs.writeFileSync(join(data, file), JSON.stringify(value));
  write('arra.json', { version: 1, name: 'zz-box', createdAt: '2026-01-01T00:00:00Z', vaults: [{ name: 'org', path: vault }], hub: { name: 'zz-org', vault } });
  write('hub-state.json', { invites: [], nodes: [NODE] });
  write('hubs.json', [HUB]);
}

/** The last commit, from the file git keeps it in (asked hundreds of times in a test: no process each time), and the files that lie there. */
const repo = (dir: string) => [fs.readFileSync(join(dir, '.git/refs/heads/main'), 'utf8').trim(), ...(fs.readdirSync(dir, { recursive: true }) as string[]).filter((file) => !file.startsWith('.git')).sort()].join('\n');
/** What the writes leave behind: the hub's own files, the two repos, the rows. */
export const effects = () => ({
  hubState: state('hub-state.json'), hubs: state('hubs.json'), config: state('arra.json'), vault: repo(vault), stray: repo(stray),
  rows: rows<{ n: number }>('SELECT count(*) n FROM oracle_documents')[0]!.n,
});

type Write = [path: string, body: Record<string, unknown>, changes: 'hubState' | 'hubs' | 'vault' | 'rows'];
let n = 0;
/** Every write that can succeed on this box, a fresh text each time, and what it changes. */
export const WRITES = (): Write[] => [
  ['arra/hub/invite', { for: '1h', label: 'zz' }, 'hubState'], ['arra/hub', { action: 'invite', for: '1h' }, 'hubState'],
  ['arra/hub/revoke', { id: 'zz-node', why: 'zz' }, 'hubState'], ['arra/hub', { action: 'revoke', id: 'zz-node', why: 'zz' }, 'hubState'],
  ['arra/hubs/leave', { name: 'zz-hub' }, 'hubs'], ['arra/hub', { action: 'leave', name: 'zz-hub' }, 'hubs'],
  ['arra/retire', { thing: `zz ${n++}`, successor: 'nothing', why: 'zz' }, 'vault'], ['arra/hub', { action: 'retire', thing: `zz ${n++}`, successor: 'nothing', why: 'zz' }, 'vault'],
  ['arra/share', { text: `zz note ${n++}`, vault: 'org' }, 'vault'], ['arra/vault', { action: 'share', text: `zz note ${n++}`, vault: 'org' }, 'vault'],
  ['arra/sync', { vault: 'org' }, 'rows'],
];
/** Writes that come to nothing here also for the owner: asked only whether the door is shut. */
export const OTHER_WRITES: Array<[path: string, body: Record<string, unknown>]> = [
  ['arra/join', { url: 'http://127.0.0.1:9', code: 'ZZZZ-ZZZZ-ZZZZ' }], ['arra/hub', { action: 'join' }], ['arra/hub', { action: ['nodes'] }], ['arra/hub', {}],
  ['arra/snapshot/create', {}], ['arra/snapshot/push', {}], ['arra/snapshot/pull', {}], ['arra/snapshot/list', {}],
  ['arra/vault', { action: 'sync', vault: 'org' }], ['arra/vault', {}],
  ...['create', 'push', 'pull', 'zz', 'list '].map((name): [string, Record<string, unknown>] => ['arra/vault', { action: `snapshot_${name}` }]), ['arra/vault', { action: ['search'] }],
];
/** Reads, two of them through the dispatch doors. */
export const READS: Array<[method: string, path: string, body?: Record<string, unknown>]> = [
  ['GET', 'arra/status'], ['GET', 'arra/spaces'], ['GET', 'arra/hub/nodes'], ['GET', 'arra/hubs'], ['GET', 'arra/snapshots'],
  ['POST', 'arra/hub', { action: 'nodes' }], ['POST', 'arra/hub', { action: 'hubs' }], ['POST', 'arra/vault', { action: 'snapshot_list' }], ['POST', 'arra/vault', { action: 'search', q: 'zz' }],
];
