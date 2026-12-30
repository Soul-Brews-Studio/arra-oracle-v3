/**
 * `notes give-back <file> [--undo] [--apply] [--data-dir <dir>] [--vault-dir <dir>]`: see src/cli/notes/give-back.ts. The master token is read from
 * stdin, never from an argument (every program can read those). It guards against a slip, and against an agent that has no token; it
 * does not stop somebody with a shell on the machine who can read the token or write the database.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const USAGE = 'usage: <a command that prints the master token> | notes give-back <file as the dry run lists it> [--undo] [--apply] [--data-dir <dir>] [--vault-dir <dir>]';

export async function giveBackCommand(args: string[], readToken: () => Promise<string> = () => (process.stdin.isTTY ? Promise.resolve('') : Bun.stdin.text())): Promise<number> {
  const files: string[] = [], dirs: Record<string, string> = {};
  let undo = false, apply = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === '--undo') undo = true; else if (arg === '--apply') apply = true;
    else if ((arg === '--data-dir' || arg === '--vault-dir') && args[i + 1] && !args[i + 1]!.startsWith('--')) dirs[arg] = path.resolve(args[i += 1]!);
    else if (arg.startsWith('--')) { console.error(USAGE); return 1; }
    else files.push(arg);
  }
  if (files.length !== 1) { console.error(`One file per call.\n${USAGE}`); return 1; }
  const { holdsMasterToken } = await import('@/middleware/all-spaces.ts');
  // Which tokens are the master's, and that none set opens nothing, is the server's own answer. There is no second rule here.
  const given = (await readToken()).trim();
  let holds = false;
  try { holds = !!given && holdsMasterToken(new Headers({ authorization: `Bearer ${given}` })); } catch { /* not a token */ }
  if (!holds) { console.error(`Refused: the server\'s master token (ORACLE_MCP_HTTP_TOKEN) is needed on stdin, and has to be set here as the server has it.\n${USAGE}`); return 1; }

  const { privateSpaces } = await import('@/middleware/private-spaces.ts');
  if (privateSpaces().size === 0) { console.error('No private space is set (ORACLE_PRIVATE_SPACES is empty): nothing is closed.'); return 1; }
  const config = await import('@/config.ts');
  const root = dirs['--data-dir'] ?? config.REPO_ROOT, dbPath = dirs['--data-dir'] ? path.join(root, 'oracle.db') : config.DB_PATH;
  if (!fs.existsSync(dbPath)) { console.error('No database there'); return 1; }
  const { vaultOf } = await import('@/vault/vault-of.ts');
  const { giveBack, Refused } = await import('@/cli/notes/give-back.ts');
  const sqlite = new Database(dbPath, { readwrite: true });
  try {
    sqlite.exec('PRAGMA busy_timeout = 10000');
    const vaultRoot = dirs['--vault-dir'] ?? (dirs['--data-dir'] ? null : vaultOf(sqlite));
    console.log(giveBack(sqlite, { root, vaultRoot, file: files[0]!, undo, apply, by: `${os.userInfo().username}, with the master token` }));
    return 0;
  } catch (error) {
    console.error(error instanceof Refused ? `Refused: ${error.message}` : error instanceof Error ? error.message : String(error));
    return 1;
  } finally { sqlite.close(); }
}
