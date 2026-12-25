// `arra mcp` is what an agent starts: it stays, answers over stdin and stdout, and ends when the agent goes.
import { expect, test } from 'bun:test';
import { join, resolve } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const CLI = resolve(import.meta.dir, '../../../cli/src/cli.ts');
const line = (message: object) => `${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`;

test('it answers, writes nothing but answers on stdout, and ends when its input ends', async () => {
  const dir = tempDir('arra-mcp-stays-');
  const env = { PATH: process.env.PATH, HOME: dir, ORACLE_DATA_DIR: join(dir, 'data'), ORACLE_DB_PATH: join(dir, 'data', 'oracle.db'), ORACLE_REPO_ROOT: dir, ORACLE_EMBEDDER: 'none', ORACLE_HTTP_URL: '' };
  const agent = Bun.spawn([process.execPath, CLI, 'mcp'], { cwd: dir, env, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' });
  const complaints = new Response(agent.stderr).text();
  const heard: { id?: number; result?: { serverInfo?: { name: string }; tools?: { name: string }[] } }[] = [];
  const listening = (async () => {
    const decoder = new TextDecoder();
    let rest = '';
    for await (const chunk of agent.stdout) {
      const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
      rest = lines.pop()!;
      for (const text of lines) heard.push(JSON.parse(text)); // a log line on stdout would break the agent, and this
    }
  })();
  agent.stdin.write(line({ id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } } }));
  agent.stdin.write(line({ method: 'notifications/initialized' }));
  agent.stdin.write(line({ id: 2, method: 'tools/list' }));
  agent.stdin.flush();
  for (let i = 0; i < 300 && !heard.some((m) => m.id === 2) && agent.exitCode === null; i += 1) await Bun.sleep(50);
  expect(heard.map((m) => m.id), agent.exitCode === null ? '' : await complaints).toEqual([1, 2]);
  expect(heard[0].result?.serverInfo?.name).toBeTruthy();
  expect(heard[1].result?.tools?.map((tool) => tool.name)).toContain('oracle_search');
  expect(agent.exitCode).toBeNull();

  await agent.stdin.end();
  const ended = await Promise.race([agent.exited, Bun.sleep(10_000).then(() => 'still there')]);
  agent.kill();
  await listening;
  expect(ended).toBe(0);
}, 40_000);
