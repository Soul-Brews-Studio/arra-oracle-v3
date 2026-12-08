// docs/conventions/mcp-tool-names.md: every core tool is oracle_<lowercase>, no `__`, fits Claude's 64-char limit.
import { expect, test } from 'bun:test';
import { mcpTools } from '@/tools/mcp-manifest.ts';

const LOCAL = /^oracle_[a-z0-9_]+$/;
const GUIDE = '____IMPORTANT';
const names = mcpTools.map((t) => t.name);

test('every core MCP tool follows oracle_<lowercase>, the guide is the only exception', () => {
  expect(names.filter((n) => n !== GUIDE && !LOCAL.test(n))).toEqual([]);
});

test('no local tool contains `__` (reserved for <peer>__<tool>)', () => {
  expect(names.filter((n) => n !== GUIDE && n.includes('__'))).toEqual([]);
});

test('every name fits Claude Code\'s 64 chars behind mcp__arra-delta__', () => {
  expect(names.filter((n) => `mcp__arra-delta__${n}`.length > 64)).toEqual([]);
});
