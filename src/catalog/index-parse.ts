/**
 * What a plugin index file may say: pointers only. `{ "version": 1, "plugins": [{ name, repo, provides, description,
 * minArra }] }`. Each entry is checked (a name, an owner/repo GitHub source); nothing else in it is read or trusted.
 */
import { githubSource } from './install.ts';

const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export interface IndexEntry { name: string; repo: string; provides: string[]; description: string; minArra?: string }

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
export const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Entries that pass the checks (a name, an owner/repo GitHub source), the rest counted. Pointer fields only. */
export function parseIndexEntries(raw: unknown): { entries: IndexEntry[]; skipped: number } | null {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.plugins)) return null;
  const entries: IndexEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw.plugins) {
    const name = isRecord(item) ? text(item.name, 64) : '';
    const repo = isRecord(item) ? text(item.repo, 140) : '';
    if (!isRecord(item) || !NAME.test(name) || !REPO.test(repo) || !githubSource(repo) || seen.has(name)) continue;
    seen.add(name);
    const provides = Array.isArray(item.provides) ? [...new Set(item.provides.map((v) => text(v, 40)).filter(Boolean))] : [];
    entries.push({ name, repo, provides, description: text(item.description, 500), ...(text(item.minArra, 40) ? { minArra: text(item.minArra, 40) } : {}) });
  }
  return { entries, skipped: raw.plugins.length - entries.length };
}
