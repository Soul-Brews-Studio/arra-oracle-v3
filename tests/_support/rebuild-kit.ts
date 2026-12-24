// The database is gone and only the note files are there. Three spaces on the note-writers box: `default`, `blue` (named, open
// to everybody on the machine) and `quokka` (private, with a token). All words are made up.
import { spyOn } from 'bun:test';
import { dbMod, toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';
import { reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { asOwner } from '@/plugins/standing.ts';
import { handleLearn } from '@/tools/learn.ts';
import { handleSupersede } from '@/tools/supersede.ts';

process.env.ORACLE_TENANT_TOKENS = 'quokka=quokka-test-token';
process.env.ORACLE_MCP_HTTP_TOKEN = ['the', 'owner', 'of', 'this', 'box'].join('-');
export const WORD = { default: 'pebble', blue: 'lighthouse', quokka: 'mossgate' } as const;
export type Space = keyof typeof WORD;
export const SPACES = Object.keys(WORD) as Space[];
/** The owner, but in quokka: there a caller with that space's token. No space named: nobody. */
export const headers = (space?: string): Record<string, string> =>
  !space ? {} : { 'x-oracle-tenant': space, ...(space === 'quokka' ? { 'x-oracle-tenant-token': 'quokka-test-token' } : { authorization: `Bearer ${process.env.ORACLE_MCP_HTTP_TOKEN}` }) };
/** ORACLE_PRIVATE_SPACES as the server is started with it: a new machine has none until somebody writes it down. */
export const privateList = (value?: string): void => { if (value === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = value; };

const idIn = (answer: Record<string, any>): string => { if (typeof answer.id !== 'string') throw new Error(`no note was made: ${JSON.stringify(answer)}`); return answer.id; };
export const learn = async (space: Space, pattern: string, more: Record<string, unknown> = {}): Promise<string> =>
  idIn(toolJson(await runWithTenant(space, () => handleLearn(toolContext(), { pattern, ...more } as never))).out);
export const learnHttp = async (space: Space, pattern: string): Promise<string> => idIn((await call('POST', '/api/learn', { pattern }, headers(space))).body);
/** oracle_supersede, called by the owner. */
export const replace = async (space: Space, oldId: string, newId: string, reason?: string) =>
  toolJson(await asOwner(() => runWithTenant(space, () => handleSupersede(toolContext(), { oldId, newId, reason } as never)))).out;

/** Notes of one space through both doors, one with a type and a tier, one with who said it; the old plans are replaced. */
export async function sow(space: Space): Promise<void> {
  const word = WORD[space];
  const plans = [await learn(space, `the first ${word} plan`), await learn(space, `the second ${word} plan`)] as const;
  const notes = [await learnHttp(space, `an old ${word} line over http`), await learnHttp(space, `a new ${word} line over http`)] as const;
  await learn(space, `what holds for every ${word}`, { type: 'principle', tier: 'resonance' });
  await learn(space, `what ann said of the ${word}`, { said_by: 'ann', posted_by: 'ben', room: 'attic' });
  await replace(space, ...plans, `the ${word} moved: "twice",\nand once more`);
  await call('PUT', `/api/learn/${notes[0]}`, { supersededBy: notes[1], supersededReason: 'said better' }, headers(space));
}

export interface Known { file: string; space: string; type: string; tier: string; said_by: string | null; posted_by: string | null; room: string | null; by: string | null; replaced: number; reason: string | null }
/** Every row, as far as a file can say it. An index run for a named space puts the space before its ids: `by` is compared without it. */
export const everyRow = (): Known[] => (dbMod.sqlite.query(`SELECT source_file AS file, tenant_id AS space, type, tier, said_by, posted_by, room, superseded_by AS by,
  superseded_at IS NOT NULL AS replaced, superseded_reason AS reason FROM oracle_documents ORDER BY source_file, tenant_id, id`).all() as Known[])
  .map((row) => ({ ...row, by: row.by && row.by.startsWith(`${row.space}:`) ? row.by.slice(row.space.length + 1) : row.by }));
/** The spaces that have this word in a stored text. */
export const spacesWith = (word: string): string[] => [...new Set((dbMod.sqlite.query('SELECT d.tenant_id AS t FROM oracle_fts f JOIN oracle_documents d ON d.id = f.id WHERE oracle_fts MATCH ?').all(word) as Array<{ t: string }>).map((row) => row.t))].sort();

/** A new, empty database: every table, whatever it holds. */
export function emptyDatabase(): void {
  const { sqlite } = dbMod;
  const names = (sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'oracle_fts%' AND name NOT LIKE '%migrations%'").all() as Array<{ name: string }>).map(({ name }) => name);
  for (const name of names) try { sqlite.exec(`DELETE FROM "${name}"`); } catch { /* the inside of a virtual table */ }
  sqlite.exec('DELETE FROM oracle_fts');
}
/** One index run, for no space (= default) unless named; what it said, line by line. */
export async function run(space?: string): Promise<string[]> {
  const said: string[] = [];
  const spies = (['log', 'warn'] as const).map((kind) => spyOn(console, kind).mockImplementation((...words: unknown[]) => { said.push(words.join(' ')); }));
  try { await reindex(space); } finally { for (const spy of spies) spy.mockRestore(); }
  return said;
}
