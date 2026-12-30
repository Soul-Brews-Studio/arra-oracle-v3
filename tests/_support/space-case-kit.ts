// One spelling per space (#3388): the all-spaces kit's database (default 8, blue-river 6, cedar 4 notes) plus rows an
// earlier build stored under another case of an id: two notes of `Cedar`, which are the space `cedar`'s.
import { ask, dbMod, insert, COUNTS, TERM } from './all-spaces-kit.ts';

const base = Date.UTC(2026, 11, 21);
dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('Cedar', 'Cedar', 'active', base, base);
insert('oldcase-0', 'Cedar', 'ψ/memory/oldcase-0.md', base + 200);
insert('oldcase-1', 'Cedar', 'ψ/memory/oldcase-1.md', base + 201);
dbMod.forgetSpaceSpellingsForTests?.();

export const OLD_CASE_NOTES = 2;
export { ask, dbMod, COUNTS, TERM };

const saved = process.env.ORACLE_TENANT_TOKENS;
export function tokens(value: string | undefined): void {
  if (value === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = value;
}
export const restoreTokens = () => tokens(saved);
