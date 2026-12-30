/**
 * One spelling per space (#3388). A space id is compared and stored lowercased: `Blue`, `BLUE` and `blue` name the same
 * space, `blue`. The door (src/middleware/tenant.ts: headers, token and API-key maps, runWithTenant) hands everything
 * downstream the canonical id, so a different-case id is never a third space with its own rows, directory or token rule.
 *
 * Rows an earlier build stored under another spelling (`Blue`) stay where they are and stay readable by their space:
 * `spaceSpellings('blue')` is the canonical id plus every such stored spelling, and the readers compare against that list.
 * The list comes from the database (src/db/space-spellings.ts registers the lookup), so this file imports nothing.
 */
type Lookup = (canonicalId: string) => string[];

let legacyLookup: Lookup = () => [];

/** The id every layer uses for this space: trimmed and lowercased. `*` (all spaces) is not an id and stays as it is. */
export function canonicalSpaceId(id: string): string {
  return id.trim().toLowerCase();
}

/** True when two ids name one space. */
export function sameSpace(a: string | undefined | null, b: string | undefined | null): boolean {
  return typeof a === 'string' && typeof b === 'string' && canonicalSpaceId(a) === canonicalSpaceId(b);
}

/** The database's side: stored spellings of a canonical id that are not the canonical one. */
export function setLegacySpellingLookup(lookup: Lookup): void {
  legacyLookup = lookup;
}

/** Every spelling rows of this space may carry: the canonical id first, then the ones an earlier build stored. */
export function spaceSpellings(id: string): string[] {
  const canonical = canonicalSpaceId(id);
  let legacy: string[] = [];
  try { legacy = legacyLookup(canonical); } catch { /* no database yet: only the canonical spelling */ }
  return [canonical, ...legacy.filter((spelling) => spelling !== canonical && canonicalSpaceId(spelling) === canonical)];
}

/** `<column> = ?` for a space, or `<column> IN (?,..)` where an earlier build stored it under other spellings too. */
export function spaceSql(column: string, id: string): { sql: string; params: string[] } {
  const params = spaceSpellings(id);
  return { sql: params.length === 1 ? `${column} = ?` : `${column} IN (${params.map(() => '?').join(',')})`, params };
}
