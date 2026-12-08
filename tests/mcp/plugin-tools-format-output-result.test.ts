import { expect, test } from 'bun:test';
import { pluginMcpToolsFrom } from '@/mcp/plugin-tools.ts';
import { runtimeReturning } from './support/plugin-runtime.ts';

test('plugin MCP handler unwraps output strings', async () => {
  const [tool] = pluginMcpToolsFrom(runtimeReturning({ output: 'done' }));
  expect((await tool.handler({}, {} as any)).content[0].text).toBe('done');
});
