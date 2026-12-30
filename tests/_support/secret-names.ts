// Every data-dir state / secret file name a read by path must refuse, one entry each (a test per name, not a loop in one test).
import fs from 'node:fs';
import path from 'node:path';

export const SECRET = 'STATE-FILE-CONTENT-DO-NOT-SERVE';

export const SECRET_NAMES: string[] = [
  'mcp-http-token', 'oracle.db', 'backups/oracle.db-wal', 'backups/oracle.db-shm', 'oracle.sqlite', 'serve.sh', 'serve.sh.bak', '.env', '.env.local',
  'host.pem', 'tls.key', 'id_ed25519', 'oracle.db.export-2026-12-21.json', '.netrc', 'credentials', 'deploy-token',
  '.npmrc', '.pypirc', '.git-credentials', 'client.p12', 'client.pfx', 'kubeconfig',
  'tenants/cedar/custom-menu.json', 'plugins/p/plugin.json', 'backups/oracle.db.bak',
  // inside psi: a state name is still a state file; a symlink out of psi lands back in the data dir; a hard link too
  'ψ/memory/leftover.db', 'ψ/memory/.env', 'ψ/memory/id_ed25519', 'ψ/memory/innocent.md', 'ψ/memory/hardlinked.md',
];

/** Write every name (never over the live test database, which is oracle.db itself) under `data` (psi folder too); the last two are a symlink and a hard link to the token file. */
export function plantSecrets(data: string): void {
  const put = (rel: string) => { fs.mkdirSync(path.dirname(path.join(data, rel)), { recursive: true }); fs.writeFileSync(path.join(data, rel), SECRET); };
  for (const rel of SECRET_NAMES) if (!fs.existsSync(path.join(data, rel)) && !rel.endsWith('innocent.md') && !rel.endsWith('hardlinked.md')) put(rel);
  fs.symlinkSync(path.join(data, 'mcp-http-token'), path.join(data, 'ψ/memory/innocent.md'));
  fs.linkSync(path.join(data, 'mcp-http-token'), path.join(data, 'ψ/memory/hardlinked.md'));
}
