// Every stdout line of the stdio MCP entry must be a JSON-RPC frame (4e7bda5f, mdes-innova, PR #2929).
import { expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('src/index.ts keeps stdout JSON-RPC only', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mcp-stdout-'));
  const proc = Bun.spawn(['bun', 'src/index.ts'], {
    stdin: 'pipe', stdout: 'pipe', stderr: 'ignore',
    env: { ...process.env, ORACLE_DATA_DIR: dir, ORACLE_REPO_ROOT: dir },
  });
  proc.stdin.write(JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } },
  }) + '\n');
  proc.stdin.flush();
  const reader = proc.stdout.getReader();
  let buf = '';
  const deadline = Date.now() + 20_000;
  while (!buf.includes('"id":1') && Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += new TextDecoder().decode(value);
  }
  proc.kill();
  const lines = buf.split('\n').filter(Boolean);
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) expect(() => JSON.parse(line)).not.toThrow();
  expect(JSON.parse(lines[lines.length - 1]).result.serverInfo.name).toBe('arra-oracle-v3');
}, 30_000);
