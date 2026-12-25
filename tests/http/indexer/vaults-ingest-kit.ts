// Shared fixture for the vault ingest route tests: two vaults under the indexer root, one with a clone, one tenant.
import fs from 'fs';
import os from 'os';
import path from 'path';

export async function ingestKit() {
  const saved = { root: process.env.ORACLE_REPO_ROOT, data: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-ingest-'));
  const root = path.join(tmp, 'vault');
  process.env.ORACLE_REPO_ROOT = root;
  process.env.ORACLE_DATA_DIR = path.join(tmp, 'data');
  process.env.ORACLE_DB_PATH = path.join(tmp, 'data', 'oracle.db');
  fs.mkdirSync(process.env.ORACLE_DATA_DIR, { recursive: true });
  const put = (rel: string, body: string) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  put('github.com/acme/one-oracle/ψ/memory/learnings/own-note.md', '# Own note\n\nwritten by the oracle itself');
  put('github.com/acme/one-oracle/ψ/learn/o/r/origin/CLONED.md', '# Cloned\n\nfrom somebody else');
  put('github.com/acme/two-oracle/ψ/memory/learnings/other.md', '# Other\n\nanother vault');

  const dbMod = await import('@/db/index.ts');
  dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
  const { default: routes } = await import('@/routes/indexer/routes.gen.ts');
  const post = (body: unknown, headers: Record<string, string> = {}) => routes.handle(new Request('http://local/api/indexer/vaults/ingest', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  }));
  const status = async (id: string) => (await (await routes.handle(new Request(`http://local/api/indexer/vaults/ingest/${id}`))).json()) as { job: { status: string; results: unknown[] } };
  const finished = async (id: string) => { for (let i = 0; i < 200; i++) { const s = await status(id); if (s.job.status !== 'running') return s.job; await new Promise((r) => setTimeout(r, 25)); } throw new Error('ingest did not finish'); };
  const files = (space: string) => (dbMod.sqlite.prepare('SELECT source_file FROM oracle_documents WHERE tenant_id = ?').all(space) as Array<{ source_file: string }>).map((r) => r.source_file);
  const cleanup = () => {
    dbMod.closeDb();
    for (const [k, v] of [['ORACLE_REPO_ROOT', saved.root], ['ORACLE_DATA_DIR', saved.data], ['ORACLE_DB_PATH', saved.db]] as const) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  };
  return { post, status, finished, files, cleanup, dbMod, put, routes };
}
