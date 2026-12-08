/** The first three federation interfaces. Add new ones here; never change a published id's contract. */
import { defineInterface, type ArraInterface, type PeerAnswer } from './interface.ts';

export interface SearchInput { q: string; limit?: number }
export interface SearchHit { id: string; title?: string; score?: number; source_file?: string }
export interface SearchOutput { results: SearchHit[] }
export type MergedHit = SearchHit & { peer: string; rrf: number };

/** Reciprocal-rank fusion across oracles: each list votes 1/(k+rank); a note several oracles rank high wins. */
export function rrfMerge(answers: PeerAnswer<SearchOutput>[], k = 60): MergedHit[] {
  const byKey = new Map<string, MergedHit>();
  for (const { peer, output } of answers) {
    (output?.results ?? []).forEach((hit, rank) => {
      const key = `${peer}:${hit.id}`;
      const prev = byKey.get(key);
      const rrf = (prev?.rrf ?? 0) + 1 / (k + rank + 1);
      byKey.set(key, { ...hit, peer, rrf });
    });
  }
  return [...byKey.values()].sort((a, b) => b.rrf - a.rrf);
}

export const SEARCH_V1 = defineInterface<SearchInput, SearchOutput, MergedHit[]>({
  id: 'arra.search/1',
  summary: 'Find notes by text. Each oracle searches what it lets out; answers merge by rank fusion.',
  input: { type: 'object', properties: { q: { type: 'string' }, limit: { type: 'number' } }, required: ['q'] },
  output: { type: 'object', properties: { results: { type: 'array', items: { type: 'object' } } }, required: ['results'] },
  aliases: { q: ['query'] },
  merge: (answers) => rrfMerge(answers),
});

export interface AskOutput { answer: string; sources?: string[] }
export const ASK_V1 = defineInterface<{ question: string }, AskOutput, Array<AskOutput & { peer: string }>>({
  id: 'arra.ask/1',
  summary: 'Ask an oracle a question; every answer is kept, labelled with who said it.',
  input: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] },
  output: { type: 'object', properties: { answer: { type: 'string' }, sources: { type: 'array' } }, required: ['answer'] },
  merge: (answers) => answers.map(({ peer, output }) => ({ ...output, peer })),
});

export interface TiersOutput { tiers: Array<{ key: string; label?: string; count?: number }> }
export const TIERS_V1 = defineInterface<Record<string, never>, TiersOutput, Record<string, TiersOutput['tiers']>>({
  id: 'arra.tiers/1',
  summary: 'The memory tiers an oracle has, with counts; one list per oracle.',
  input: { type: 'object', properties: {} },
  output: { type: 'object', properties: { tiers: { type: 'array' } }, required: ['tiers'] },
  merge: (answers) => Object.fromEntries(answers.map(({ peer, output }) => [peer, output?.tiers ?? []])),
});

/** A message to another oracle's session (Nat 2026-12-08: "like claude channel's discord"). `from` is never trusted from
 * the caller: arra sets it to the paired peer's name (src/mcp/peer-policy.ts). */
export interface ChatInput { text: string; thread?: string; from?: string }
export interface ChatOutput { delivered: boolean; id: string }
export const CHAT_V1 = defineInterface<ChatInput, ChatOutput, Array<ChatOutput & { peer: string }>>({
  id: 'arra.chat/1',
  summary: 'Send a message into another oracle\'s session; each oracle answers delivered + id.',
  input: { type: 'object', properties: { text: { type: 'string' }, thread: { type: 'string' } }, required: ['text'] },
  output: { type: 'object', properties: { delivered: { type: 'boolean' }, id: { type: 'string' } }, required: ['delivered', 'id'] },
  merge: (answers) => answers.map(({ peer, output }) => ({ ...output, peer })),
});

export const INTERFACES: ReadonlyArray<ArraInterface<any, any, any>> = [SEARCH_V1, ASK_V1, TIERS_V1, CHAT_V1];
export const interfaceById = (id: string) => INTERFACES.find((i) => i.id === id);
