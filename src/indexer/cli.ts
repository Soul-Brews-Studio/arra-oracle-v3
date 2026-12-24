/**
 * CLI entrypoint for running the Oracle indexer
 */

import fs from 'fs';
import path from 'path';
import { DB_PATH, REPO_ROOT } from '../config.ts';
import { sqlite } from '../db/index.ts';
import { getVaultPsiRoot } from '../vault/handler.ts';
import { assertPrivateListSet, assertPrivateSpacesKnown } from '../vault/private-setting.ts';
import type { IndexerConfig } from '../types.ts';
import { closedSince } from './closed-notes.ts';
import { OracleIndexer } from './index.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { isValidTenantId, runWithTenant } from '../middleware/tenant.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';

// Prefer vault repo for centralized indexing, fall back to local psi/ detection
const scriptDir = import.meta.dirname || path.dirname(new URL(import.meta.url).pathname);
const projectRoot = path.resolve(scriptDir, '..', '..');

function resolveRepoRoot(repoRootOverride = process.env.ORACLE_REPO_ROOT): string {
  if (repoRootOverride) return repoRootOverride;

  const vaultResult = getVaultPsiRoot();
  const vaultRoot = 'path' in vaultResult ? vaultResult.path : null;

  // Vault may have project-first layout (github.com/org/repo/psi/) without a root psi/
  const vaultHasContent = vaultRoot && (
    fs.existsSync(path.join(vaultRoot, '\u03c8')) ||
    fs.existsSync(path.join(vaultRoot, 'github.com'))
  );

  return vaultHasContent ? vaultRoot :
    fs.existsSync(path.join(projectRoot, '\u03c8')) ? projectRoot : process.cwd();
}

export function createIndexerConfig(repoRootOverride = process.env.ORACLE_REPO_ROOT): IndexerConfig {
  return {
    repoRoot: resolveRepoRoot(repoRootOverride),
    dbPath: DB_PATH,
    sourcePaths: {
      resonance: '\u03c8/memory/resonance',
      learnings: '\u03c8/memory/learnings',
      retrospectives: '\u03c8/memory/retrospectives',
      distillations: '\u03c8/memory/distillations',
      learn: '\u03c8/learn',
      // Opt-in: set ORACLE_INDEX_SECURITY_CORPUS=1 to include \u03c8/learn/security-corpus/.
      // Default OFF because the corpus has ~36k files (one-time index ~10-30 min).
      security_corpus: process.env.ORACLE_INDEX_SECURITY_CORPUS === '1'
        ? '\u03c8/learn/security-corpus'
        : undefined,
    }
  };
}

export type IndexerCliOptions = { repoRoot?: string; append: boolean; help: boolean };

export function parseIndexerCliArgs(args: string[]): IndexerCliOptions {
  const options: IndexerCliOptions = { append: false, help: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--append') options.append = true;
    else if (arg === '--read-only') {
      // Indexing IS writing SQLite + FTS. The flag only ever set ORACLE_VECTOR_READONLY,
      // which the indexer's own database path never reads (#2958), so it protected nothing.
      throw new Error('--read-only is not supported: indexing writes SQLite/FTS rows by definition (use --append to keep existing rows)');
    } else if (arg === '--repo-root') {
      const value = args[++i]?.trim();
      if (!value) throw new Error('--repo-root requires a path');
      options.repoRoot = value;
    } else if (arg?.startsWith('--repo-root=')) {
      const value = arg.slice('--repo-root='.length).trim();
      if (!value) throw new Error('--repo-root requires a path');
      options.repoRoot = value;
    } else {
      throw new Error(`unknown index option: ${arg}`);
    }
  }
  return options;
}

function printUsage(): void {
  console.log('Usage: bun src/indexer/cli.ts [--repo-root <path>] [--append]');
  console.log('  --repo-root <path>  Index a specific repository root');
  console.log('  --append            Upsert only; do not delete rows this repo root no longer has');
}

/** ORACLE_TENANT_ID as the space the run indexes into: checked like a tenant header, and in its one lowercased spelling (#3388). */
export function indexerTenant(env: Record<string, string | undefined> = process.env): string | undefined {
  const raw = env.ORACLE_TENANT_ID?.trim();
  if (!raw) return undefined;
  if (!isValidTenantId(raw)) throw new Error('ORACLE_TENANT_ID is not a valid space id (1-128 letters, numbers, dot, underscore, colon or dash)');
  return canonicalSpaceId(raw);
}

const real = (dir: string) => { try { return fs.realpathSync.native(dir); } catch { return path.resolve(dir); } };
/**
 * The first list of what is closed, and the time since when the private spaces have had folders (private-since.ts), are made for the notes root of this process. A run that
 * reads another folder, one it was told or stands in, would leave the old hand-offs there open and close those the owner wrote since. So it does not come first.
 */
function assertOwnNotes(root: string): void {
  if (privateSpaces().size === 0 || closedSince(sqlite) > 0 || real(root) === real(REPO_ROOT)) return;
  throw new Error(`Refusing to index: this database has no list of closed notes yet, and only a run of the notes themselves can make it. This run would read ${root}, the notes of this process are in ${REPO_ROOT}. Set ORACLE_REPO_ROOT to the folder that holds the ψ of the notes, and index other folders after that.`);
}

async function main(argv: string[]): Promise<number> {
  let options: IndexerCliOptions;
  try {
    options = parseIndexerCliArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    printUsage();
    return 1;
  }
  if (options.help) {
    printUsage();
    return 0;
  }
  // ORACLE_TENANT_ID: index into that tenant (one arra hosting several oracles' memories).
  let tenant: string | undefined;
  const config = createIndexerConfig(options.repoRoot);
  try {
    tenant = indexerTenant();
    // Which spaces are private is in the server's environment only. In a shell without it a private space's run takes everybody's notes for its own.
    assertPrivateSpacesKnown(path.join(config.repoRoot, 'ψ'));
    assertPrivateListSet(sqlite);
    assertOwnNotes(config.repoRoot);
  } catch (error) { console.error(error instanceof Error ? error.message : String(error)); return 1; }
  const indexer = new OracleIndexer(config);
  try {
    // "Indexing complete!" is logged once, by OracleIndexer.index() itself.
    await runWithTenant(tenant, () => indexer.index({ append: options.append, byHand: true }));
    return 0;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Refusing to index')) console.error(err.message); // it says what to do
    else console.error('Indexing failed:', err);
    return 1;
  } finally {
    await indexer.close();
  }
}

if (import.meta.main) {
  process.exit(await main(process.argv.slice(2)));
}
