import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ORACLE_DATA_DIR_NAME } from '../const.ts';
import { buildRegistry, type OwnerFile, type Registry } from './resolve.ts';

/** The data dir, read per call so a test (or a second tenant) that sets ORACLE_DATA_DIR after import is honoured. */
export const dataDir = (): string => process.env.ORACLE_DATA_DIR?.trim() || path.join(process.env.HOME?.trim() || process.env.USERPROFILE?.trim() || os.homedir(), ORACLE_DATA_DIR_NAME);
export const contentTypesDir = (dir: string = dataDir()): string => path.join(dir, 'content-types');

export function readOwnerFiles(dir: string = contentTypesDir()): OwnerFile[] {
  let names: string[];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { return []; }
  return names.map((name) => {
    const file = path.join(dir, name);
    try { return { file, raw: JSON.parse(fs.readFileSync(file, 'utf8')) as unknown }; }
    catch (err) { return { file, readError: `not valid JSON: ${err instanceof Error ? err.message : String(err)}` }; }
  });
}

interface Cached { signature: string; checkedAt: number; registry: Registry }
const cache = new Map<string, Cached>();
const RECHECK_MS = 1000;

function signatureOf(dir: string): string {
  try {
    return fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort().map((n) => { const s = fs.statSync(path.join(dir, n)); return `${n}:${s.mtimeMs}:${s.size}`; }).join('|');
  } catch { return ''; }
}

/**
 * The registry for a data dir. The indexer asks once per file, so the answer is kept and the folder is looked at
 * again at most once a second (`fresh` looks every time: the routes, which a person is waiting on).
 */
export function loadRegistry(opts: { dir?: string; fresh?: boolean } = {}): Registry {
  const dir = contentTypesDir(opts.dir);
  const hit = cache.get(dir);
  const now = Date.now();
  if (hit && !opts.fresh && now - hit.checkedAt < RECHECK_MS) return hit.registry;
  const signature = signatureOf(dir);
  if (hit && hit.signature === signature) { hit.checkedAt = now; return hit.registry; }
  const registry = buildRegistry(readOwnerFiles(dir));
  cache.set(dir, { signature, checkedAt: now, registry });
  return registry;
}

/** A type that exists and is switched on. A switched-off type is treated as absent for new notes (it keeps the notes it has). */
export const knownTypeKey = (key: string | null | undefined, dir?: string): boolean => !!key && loadRegistry({ dir }).byKey.get(key)?.enabled === true;
export const typeSwitchedOff = (key: string | null | undefined, dir?: string): boolean => !!key && loadRegistry({ dir }).byKey.get(key)?.enabled === false;

/** The tier a type files its notes under when no folder rule or frontmatter says otherwise (decision: resonance). */
export const defaultTierOfType = (type: string): string | null => { const t = loadRegistry().byKey.get(type); return t?.enabled ? t.default_tier : null; };
