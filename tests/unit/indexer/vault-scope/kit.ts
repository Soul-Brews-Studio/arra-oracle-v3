// A root with two vaults for the vault scope tests (#3388): links between made-up vaults.
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

export function linkRoot(name: string) {
  const root = fs.realpathSync(tempDir(name));
  const put = (rel: string, body = '# x') => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  const link = (from: string, to: string) => { const at = path.join(root, from); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(path.join(root, to), at); };
  const rel = (files: string[]) => files.map((f) => path.relative(root, f)).sort();
  return { root, put, link, rel, at: (p: string) => path.join(root, p) };
}

const KEYS = ['ORACLE_INDEX_FOLLOW_LINKS_OUT', 'ORACLE_PRIVATE_SPACES'] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
export function restoreLinkEnv() {
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
}
