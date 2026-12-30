// Every tool that can answer with this machine's session transcripts is in SESSION_TOOLS (src/mcp/session-files-policy.ts),
// the one list the member and peer rules ask. A tool named after sessions that is not there must say here why not.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { MOVED } from '@/catalog/moved.ts';
import { TOOL_GROUPS } from '@/config/tool-groups-core.ts';
import { readsSessions, SESSION_TOOLS } from '@/mcp/session-files-policy.ts';

const NOT_A_READER: Record<string, string> = {
  oracle_session_summarize: 'stores the summary its caller sends; reads no transcript',
};
const src = path.resolve(import.meta.dir, '../../src');
const sources = (fs.readdirSync(src, { recursive: true }) as string[]).filter((file) => file.endsWith('.ts'));

test('every tool name with "session" or "transcript" in it is listed, or named here with the reason', () => {
  const names = new Set<string>([...Object.values(TOOL_GROUPS).flat(), ...Object.values(MOVED).flatMap((plugin) => plugin.tools ?? [])]);
  for (const file of sources) for (const [name] of fs.readFileSync(path.join(src, file), 'utf-8').matchAll(/\boracle_\w*(?:session|transcript)\w*/g)) names.add(name);
  const loose = [...names].filter((name) => /session|transcript/.test(name) && !SESSION_TOOLS.has(name) && !NOT_A_READER[name] && !/^oracle_session_?$/.test(name)); // `oracle_session_*` in a comment
  expect(loose).toEqual([]);
  expect(names.has('oracle_session_get')).toBe(true); // the search above still finds them
});

test('every tool of a plugin that has a session tool is judged', () => {
  for (const { tools = [] } of Object.values(MOVED)) if (tools.some((name) => SESSION_TOOLS.has(name))) {
    for (const name of tools) expect({ name, judged: readsSessions(name, { sessions: {} }) || name in NOT_A_READER }).toEqual({ name, judged: true });
  }
});

test('only the known places in core open the transcripts folder', () => {
  const readers = sources.filter((file) => fs.readFileSync(path.join(src, file), 'utf-8').split('\n').some((line) => !/^\s*(\*|\/\/|\/\*)/.test(line) && /\.claude['"`,\s/]+.*projects/.test(line)));
  expect(readers.map((file) => file.split('/')[0]).filter((dir) => !['huginn', 'cli'].includes(dir!))).toEqual([]); // both run as the owner
});
