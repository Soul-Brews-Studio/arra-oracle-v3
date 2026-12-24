/**
 * A question, and what a person sees of the answer. The search finds and orders as it does at every other door; here it is only decided what is SHOWN:
 *
 *   sure     a note says it: its best sentence, its day, its file. A newer note about the same thing stands first, with the older one under it
 *   unsure   notes that come near, shown as that and not as the answer
 *   nothing  no note comes near, and that is what is said
 *
 * How near a note is: its distance in meaning (`LIMITS`, only for a model it was measured with), or how much of what the question's words weigh it holds, the
 * small words left out and a rare word counting more (`noteShare`, the search's own count).
 */
import { sqlite } from '@/db/index.ts';
import { noteShare } from '@/search/blend.ts';
import { askOwnArra } from './app.ts';
import { dayOf } from './day-of-note.ts';
import { bestLine, nearestPassages, type Near } from './best-line.ts';
import { fileOf, toldBy } from './folders.ts';
import { modelInUse } from './meaning.ts';
import { bigWords, wordStems } from './small-words.ts';

export interface Hit { id: string; source_file: string; content: string; distance?: number; model?: string }
export interface Found { id: string; source: string; file: string | null; day: string; line: string; told: 'you' | 'agent' | null; at: number; distance?: number; share?: number; /** The older note that this one stands before. */ before?: Found; }
export interface Answer { level: 'sure' | 'unsure' | 'nothing'; notes: Found[]; /** `away`: this arra has an embedder, and it does not answer now. */ by: 'meaning' | 'words' | 'away' | 'empty' }

/** Up to `sure` a note says it, farther than `far` it is about something else. Measured with the friend questions (friend/); a model that is not here decides nothing. */
const LIMITS: Array<[model: RegExp, sure: number, far: number]> = [[/^embeddinggemma/, 0.5, 0.7]];
/** The same by words: the share of the question's weight a note holds. */
const SURE = 0.5, SOME = 0.25;
/** How alike two notes must be for the newer one to stand before the older: by meaning, `NEAR` is enough when both say the answer. By words: the part of the shorter one they share. */
const SAME = 0.82, NEAR = 0.75, SHARED = 0.5;
/** Letters. Only short notes, one thing each, are weighed against each other: long ones of one shape (a look back each week) are all alike, whatever they say. */
const SHORT = 400;
const limitsOf = (model?: string) => LIMITS.find(([name]) => name.test(model ?? '')) ?? [null, 0, 0] as const;

/** A search that failed is no answer, above all not the answer that nothing is known. */
export async function getJson<T>(route: string): Promise<T> {
  const answer = await askOwnArra(route), said = await answer.json() as T & { error?: string };
  if (!answer.ok) throw new Error(`I could not search: ${said.error ?? `status ${answer.status}`}`);
  return said;
}

/** The newer notes about the same thing as this one. */
async function newerThan(first: Hit, results: Hit[], sure: ReadonlySet<string>, byMeaning: boolean): Promise<Hit[]> {
  if (first.content.length > SHORT) return [];
  const when = (hit: Hit) => dayOf(hit.id, fileOf(hit.source_file)).at, then = when(first), newer = (hit: Hit) => hit.content.length <= SHORT && there(hit.id) && when(hit) > then;
  if (byMeaning) { // a note that was told while the embedder was away has no vector: nothing is known to be near it
    const { results: near = [] } = await getJson<{ results?: Array<Hit & { score: number }> }>(`/api/similar?limit=20&id=${encodeURIComponent(first.id)}`).catch(() => ({ results: [] }));
    return near.filter((hit) => hit.score >= (sure.has(hit.id) ? NEAR : SAME) && newer(hit));
  }
  const mine = wordStems(first.content);
  return results.filter((hit) => { if (!sure.has(hit.id)) return false; const theirs = wordStems(hit.content), both = [...mine].filter((word) => theirs.has(word)).length; return both >= 2 && both / Math.min(mine.size, theirs.size) >= SHARED && newer(hit); });
}
const there = (id: string) => sqlite.query('SELECT 1 FROM oracle_documents WHERE id = ?').get(id) !== null; // a vector can outlive its note

export async function ask(question: string, show = 3): Promise<Answer> {
  if (!sqlite.query('SELECT 1 FROM oracle_documents LIMIT 1').get()) return { level: 'nothing', notes: [], by: 'empty' };
  const { results: hits = [], warning } = await getJson<{ results?: Hit[]; warning?: string }>(`/api/search?limit=10&q=${encodeURIComponent(question)}`);
  const results = hits.filter((hit) => there(hit.id));
  const by = !modelInUse() ? 'words' : !warning ? 'meaning' : /^Vector search error/.test(warning) ? 'away' : 'words';
  const words = bigWords(question), share = noteShare(sqlite, words.join(' '), results), byMeaning = results.some((hit) => hit.distance !== undefined);
  const long = byMeaning ? await nearestPassages(results.slice(0, 5), question) : new Map<string, Near>(), limits = limitsOf(modelInUse()), distance = (hit: Hit) => Math.min(hit.distance ?? 9, long.get(hit.id)?.distance ?? 9);
  const held = (hit: Hit) => (words.length ? share(hit.id) : 0);
  const asked = wordStems(question), two = (hit: Hit) => { const there = wordStems(hit.content); let n = 0; for (const word of asked) if (there.has(word)) n++; return n >= Math.min(2, Math.max(1, asked.size - 1)); }; // one word in common says it only when little else was asked
  const within = (hit: Hit, limit: 1 | 2, part: number) => distance(hit) <= limits[limit] || (held(hit) >= part && (limit === 2 || two(hit)));
  const found = (hit: Hit, more = false): Found => { const file = fileOf(hit.source_file); return { id: hit.id, source: hit.source_file, file, ...dayOf(hit.id, file), line: long.get(hit.id)?.text ?? bestLine(hit.content, question, more), told: toldBy(file), distance: distance(hit), share: held(hit) }; };
  const sure = results.filter((hit) => within(hit, 1, SURE)), shown = sure.length ? sure : results.filter((hit) => within(hit, 2, SOME)), [first] = shown;
  if (!first) return { level: 'nothing', notes: [], by };
  const instead = (await newerThan(first, results, new Set(sure.map((hit) => hit.id)), byMeaning)).map((hit) => found(hit, true)).sort((a, b) => b.at - a.at)[0], rest = shown.slice(1).filter((hit) => hit.id !== instead?.id).map((hit) => found(hit));
  if (!sure.length) return { level: 'unsure', notes: [...(instead ? [instead] : []), found(first), ...rest].slice(0, show), by };
  return { level: 'sure', notes: [instead ? { ...instead, before: found(first) } : found(first, true), ...rest].slice(0, show), by };
}
