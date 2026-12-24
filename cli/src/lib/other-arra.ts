/**
 * Has this machine another arra already? What is said about it, or null. Asked when an own arra is about to be made: the older commands then stay with
 * the one that was there.
 */
import fs from 'node:fs';
import path from 'node:path';
import { tokenFetch } from '../../../src/arra/loopback-base.ts';
import { resolveDataDir } from '../../../src/config/data-dir.ts';
import { DEFAULT_ORACLE_API, resolveOracleApiBase } from './config.ts';
import { homeFolder, type Env } from './own-arra.ts';

/** What can be seen without asking anybody: its data, or a server that somebody named. */
export function otherArraSeen(env: Env = process.env): string | null {
  const home = homeFolder(env), index = (named: Env) => path.join(resolveDataDir({ env: named, home }).dir, 'oracle.db');
  const file = [env.ORACLE_DB_PATH?.trim(), index(env), index({})].find((place) => place && fs.existsSync(place));
  if (file) return `This machine has another arra, in ${path.dirname(file).replace(home, '~')}.`;
  try { // as seen from the home folder: what one project names is not the machine's
    const { source, url } = resolveOracleApiBase({ cwd: home, env: env as NodeJS.ProcessEnv });
    return source === 'default' ? null : `This machine has another arra, at ${url}.`;
  } catch { return 'Your settings name another arra.'; }
}

/** The same, and whether an arra's server answers where one usually does. One request, and only a refused connection means that nobody is there. */
export async function otherArra(env: Env = process.env): Promise<string | null> {
  const seen = otherArraSeen(env);
  if (seen) return seen;
  try {
    const answer = await tokenFetch(`${DEFAULT_ORACLE_API}/api/v1/ping`, { signal: AbortSignal.timeout(300) });
    const { ok } = await answer.json().catch(() => null) as { ok?: unknown } | null ?? {};
    return ok === true ? `This machine has another arra, at ${DEFAULT_ORACLE_API}.` : `Something answers at ${DEFAULT_ORACLE_API}, where an arra usually does.`;
  } catch (error) {
    return (error as { code?: string }).code === 'ConnectionRefused' ? null : `I could not see whether another arra answers at ${DEFAULT_ORACLE_API}.`;
  }
}
