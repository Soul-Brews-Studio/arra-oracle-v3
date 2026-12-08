// Federation interfaces (src/federation/): declared vs guessed implementations, argument mapping, fan-out merges.
import { expect, test } from 'bun:test';
import { argsFor, discover } from '@/federation/discover.ts';
import { assertInterfaceIds } from '@/federation/interface.ts';
import { ASK_V1, SEARCH_V1, TIERS_V1, rrfMerge } from '@/federation/interfaces.ts';
import { mcpTools, toMcpToolDefinition } from '@/tools/mcp-manifest.ts';

const qSchema = { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number' } }, required: ['query'] };

test('core tools declare their interfaces and tools/list carries them in _meta', () => {
  const search = mcpTools.find((t) => t.name === 'oracle_search')!;
  expect(toMcpToolDefinition(search)._meta).toEqual({ 'arra/implements': ['arra.search/1'] });
  expect(mcpTools.find((t) => t.name === 'oracle_tiers')!.implements).toEqual(['arra.tiers/1']);
});

test('discover: declared beats guessing, a `query` field is guessed as arra.search/1, {} never guesses tiers', () => {
  const d = discover({
    local: [{ name: 'oracle_tiers', inputSchema: { type: 'object', properties: {} }, implements: ['arra.tiers/1'] }],
    neo: [{ name: 'oracle_search', inputSchema: qSchema }, { name: 'oracle_stats', inputSchema: { type: 'object', properties: {} } }],
  });
  const by = Object.fromEntries(d.interfaces.map((i) => [i.id, i.implementations]));
  expect(by['arra.search/1']).toEqual([{ tool: 'oracle_search', peer: 'neo', how: 'guessed' }]);
  expect(by['arra.tiers/1']).toEqual([{ tool: 'oracle_tiers', peer: 'local', how: 'declared' }]);
  expect(d.unmatched).toEqual(['neo:oracle_stats']);
});

test('argsFor maps an interface input onto the tool\'s own field names', () => {
  expect(argsFor(SEARCH_V1, { q: 'pkill', limit: 5 }, qSchema)).toEqual({ query: 'pkill', limit: 5 });
  expect(argsFor(SEARCH_V1, { q: 'pkill' }, { properties: { q: {} } })).toEqual({ q: 'pkill' });
});

test('search merges by rank fusion and tags each hit with its oracle; ask keeps every answer; tiers per oracle', () => {
  const merged = rrfMerge([
    { peer: 'local', tool: 'oracle_search', output: { results: [{ id: 'a' }, { id: 'b' }] } },
    { peer: 'neo', tool: 'oracle_search', output: { results: [{ id: 'x' }] } },
  ]);
  expect(merged.map((h) => `${h.peer}:${h.id}`)).toEqual(['local:a', 'neo:x', 'local:b']);
  expect(ASK_V1.merge([{ peer: 'neo', tool: 't', output: { answer: 'yes' } }])).toEqual([{ answer: 'yes', peer: 'neo' }]);
  expect(TIERS_V1.merge([{ peer: 'neo', tool: 't', output: { tiers: [{ key: 'learning' }] } }])).toEqual({ neo: [{ key: 'learning' }] });
});

test('plugin manifests may only name arra.<x>/<n> interfaces', () => {
  expect(() => assertInterfaceIds(['arra.search/1'], 'x')).not.toThrow();
  expect(() => assertInterfaceIds(['search'], 'x')).toThrow('interface ids');
  expect(() => assertInterfaceIds('arra.search/1', 'x')).toThrow();
});
