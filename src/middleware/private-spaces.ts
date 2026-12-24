/**
 * Private spaces (#3374). ORACLE_PRIVATE_SPACES is a comma list of space ids. A private space is never listed, never
 * part of an all-spaces read, takes no Connect invite or token, and is refused unless ORACLE_TENANT_TOKENS has its OWN
 * entry (the `*` token does not count). 'default' and '*' can never be private. No import from tenant.ts: it imports this.
 */
const NEVER_PRIVATE = new Set(['default', '*']);
const warned = new Set<string>();

export function privateSpaces(raw: string = process.env.ORACLE_PRIVATE_SPACES ?? ''): Set<string> {
  const ids = new Set<string>();
  for (const part of raw.split(',')) {
    const id = part.trim().toLowerCase(); // one normal form for every layer (#3383): 'Default' is 'default'
    if (!id) continue;
    if (NEVER_PRIVATE.has(id)) {
      if (!warned.has(id)) { warned.add(id); console.warn(`ORACLE_PRIVATE_SPACES: "${id}" can never be private; ignored`); }
      continue;
    }
    ids.add(id);
  }
  return ids;
}

export function isPrivateSpace(id: string | undefined, raw?: string): boolean {
  if (!id) return false;
  return privateSpaces(raw).has(id.trim().toLowerCase()); // tenants/RELIC and tenants/relic are one directory on macOS (#3383)
}

/** What a log without a space column keeps in place of the path of a private space's note. */
export const PRIVATE_IN_LOG = '(private space)';

/** Why a private space's search answers by keyword alone (#3436): its question is never embedded for, or searched in, the shared store. */
export const PRIVATE_SPACE_KEYWORD_ONLY = 'a private space is not searched in the shared vector store';

export const PRIVATE_SPACE_REFUSAL = (id: string): string => `"${id}" is a private space: it takes no invite, token or vault ingest through this route`;

/** `AND lower(<alias>.tenant_id) NOT IN (?,..)` for an all-spaces read, or no clause when no space is private. */
export function notPrivateSql(alias: string, raw?: string): { clause: string; params: string[] } {
  const ids = [...privateSpaces(raw)];
  if (ids.length === 0) return { clause: '', params: [] };
  return { clause: `AND lower(${alias}.tenant_id) NOT IN (${ids.map(() => '?').join(',')})`, params: ids };
}

/** The private space a project path belongs to (a path segment names it, any case), if any: its vault is not shared. */
export function privateSpaceOfProject(project: string, raw?: string): string | undefined {
  const lower = project.trim().toLowerCase();
  const segments = lower.split(/[\\/]+/).filter(Boolean);
  return [...privateSpaces(raw)].find((id) => lower === id || segments.includes(id));
}
