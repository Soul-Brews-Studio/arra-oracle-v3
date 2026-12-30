// A tier-made tool takes a content type (#3432); the tool's tier wins over the type's default tier (decision: resonance).
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { mcpSession, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';
import { provenanceOf } from '@/content-types/api.ts';
import { db, sqlite } from '@/db/index.ts';

afterAll(restoreEnv);

test('a remembered decision is in tier memory with its own fields', async () => {
  void db;
  const session = await mcpSession();
  const tool = (await session.client.listTools()).tools.find((t) => t.name === 'oracle_remember')!;
  expect(Object.keys(tool.inputSchema.properties!)).toEqual(expect.arrayContaining(['type', 'fields']));
  expect(tool.inputSchema.required).not.toContain('type');
  const said = await session.call('oracle_remember', { text: 'we keep sqlite', said_by: 'ann', type: 'decision', fields: { decided_by: ['ann'], status: 'accepted' } });
  expect(said.isError).toBeUndefined();
  const answer = JSON.parse(said.content[0].text);
  expect(answer).toMatchObject({ tier: 'memory', type: 'decision' });
  expect(row(answer.id)).toMatchObject({ tier: 'memory', type: 'decision' });
  const file = fs.readFileSync(answer.file, 'utf-8');
  for (const line of [/^tier: memory$/m, /^type: decision$/m, /^status: accepted$/m, /^decided_by: \[ann\]$/m]) expect(file).toMatch(line);
  expect(provenanceOf(sqlite, answer.id)!.fields).toEqual({ decided_by: ['ann'], status: ['accepted'] });
  await session.close();
});
