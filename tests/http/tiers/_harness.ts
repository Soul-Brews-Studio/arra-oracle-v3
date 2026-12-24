/**
 * A temp data dir, a temp database and a temp vault for one test file. Nothing here can reach ~/.arra-oracle-v2:
 * ORACLE_DB_PATH is set before the db module loads, and the production-db guard refuses anything else.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const ENV = ['ORACLE_DATA_DIR', 'ORACLE_DB_PATH', 'ORACLE_REPO_ROOT'] as const;

export interface TestDoc {
  id: string; sourceFile: string; type?: string; tier?: string; content?: string;
  createdAt?: number; supersededBy?: string | null; tenant?: string;
}

export async function tierHarness(label: string) {
  const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
  const root = mkdtempSync(join(tmpdir(), `tiers-${label}-`));
  const vault = join(root, 'vault');
  mkdirSync(vault);
  const dbPath = join(root, 'oracle.db');
  process.env.ORACLE_DATA_DIR = root;
  process.env.ORACLE_DB_PATH = dbPath;
  process.env.ORACLE_REPO_ROOT = vault;
  const dbMod = await import('@/db/index.ts');
  dbMod.resetDefaultDatabaseForTests(dbPath);
  const { sqlite } = dbMod;

  return {
    root, vault, dbMod, sqlite,
    addDoc(d: TestDoc): void {
      sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, tier, superseded_by)
        VALUES (?, ?, ?, ?, '[]', ?, ?, ?, ?, ?)`).run(d.id, d.tenant ?? 'default', d.type ?? 'learning', d.sourceFile, d.createdAt ?? 1000, d.createdAt ?? 1000, 1, d.tier ?? 'learning', d.supersededBy ?? null);
      sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(d.id, d.content ?? `Title of ${d.id}\nbody of ${d.id}`, '');
    },
    tierOf(sourceFile: string): string | undefined {
      return (sqlite.prepare('SELECT tier FROM oracle_documents WHERE source_file = ? LIMIT 1').get(sourceFile) as { tier: string } | null)?.tier;
    },
    put(rel: string, text: string): string {
      const file = join(vault, rel);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
      return file;
    },
    read: (rel: string) => readFileSync(join(vault, rel), 'utf-8'),
    exists: (rel: string) => existsSync(join(vault, rel)),
    restore(): void {
      for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
      dbMod.resetDefaultDatabaseForTests(':memory:');
      if (existsSync(root)) rmSync(root, { recursive: true });
    },
  };
}

export const json = (res: Response) => res.json() as Promise<Record<string, any>>;
export const put = (url: string, body: unknown) => new Request(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
export const post = (url: string, body: unknown) => new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
/** The same POST as an agent: the MCP proxy and the tier tools mark their calls with x-arra-client: mcp. */
export const postAsAgent = (url: string, body: unknown) => new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-arra-client': 'mcp' }, body: JSON.stringify(body) });
export const patch = (url: string, body: unknown) => new Request(url, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
