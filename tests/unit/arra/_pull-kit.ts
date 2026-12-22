// A throwaway data dir with a hub whose key a crafted archive can match, and a builder for archives.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function makePullNode() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'arra-pull-')));
  const dir = path.join(root, 'data');
  fs.mkdirSync(dir, { recursive: true });
  // a temp HOME: nothing here may write under the real one
  process.env.HOME = path.join(root, 'home');
  fs.mkdirSync(process.env.HOME, { recursive: true });
  process.env.ORACLE_DATA_DIR = dir;
  process.env.ORACLE_DB_PATH = path.join(dir, 'oracle.db');
  process.env.ORACLE_EMBEDDER = 'none';
  return { root, dir };
}

export async function setup(dir: string) {
  const { writeHubs } = await import('@/arra/state.ts');
  const snap = await import('@/arra/snapshot.ts');
  writeHubs([{ name: 'h', url: 'http://127.0.0.1:1', nodeId: 'n', token: 't', joinedAt: '', expiresAt: null, lastSyncSha: 'abcdef1234567890' }], dir);
  return { snap, key: snap.currentKey(dir, 'h') };
}

/** Build `<root>/<name>` from files (rel -> text) with a manifest; `extra` runs inside the staging folder before packing. */
export function buildArchive(root: string, key: object, parts: unknown, files: Record<string, string>, members: string[], extra?: (stage: string) => void, name = 'a.tar.zst'): string {
  const stage = fs.mkdtempSync(path.join(root, 'stage-'));
  fs.writeFileSync(path.join(stage, 'manifest.json'), JSON.stringify({ ...key, file: 'x', createdAt: '', node: 'a', docs: {}, parts }));
  for (const [rel, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(stage, rel)), { recursive: true }); fs.writeFileSync(path.join(stage, rel), text); }
  extra?.(stage);
  const archive = path.join(root, name);
  const r = Bun.spawnSync(['tar', '--zstd', '-cf', archive, 'manifest.json', ...members], { cwd: stage, stderr: 'pipe' });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return archive;
}

export const names = (dir: string) => fs.readdirSync(dir).sort();
