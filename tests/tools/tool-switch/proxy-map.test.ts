import { expect, test } from 'bun:test';
import { proxyRequestForTool } from '@/mcp/http-proxy.ts';
import { mcpToolByName } from '@/tools/mcp-manifest.ts';
import { mcpRestMapByName } from '@/tools/mcp-rest-map.ts';
import { TOOL_GROUPS } from '@/config/tool-groups.ts';

test('oracle_tools is a knowledge-group tool that proxy mode maps: list to GET, the rest to the guarded toggle route', () => {
  expect(mcpToolByName.get('oracle_tools')).toMatchObject({ group: 'knowledge', readOnly: false });
  expect(TOOL_GROUPS.knowledge).toContain('oracle_tools');
  expect(mcpRestMapByName.get('oracle_tools')).toMatchObject({ remoteable: true, method: 'POST', path: '/api/settings/tools/toggle' });

  expect(proxyRequestForTool('oracle_tools', { action: 'list' })).toEqual({ method: 'GET', path: '/api/settings/tools', query: {}, body: undefined });
  const tools = ['oracle_learn', 'trace'];
  expect(proxyRequestForTool('oracle_tools', { action: 'enable', tools })).toMatchObject({ method: 'POST', path: '/api/settings/tools/toggle', body: { enable: tools } });
  expect(proxyRequestForTool('oracle_tools', { action: 'disable', tools })).toMatchObject({ method: 'POST', path: '/api/settings/tools/toggle', body: { disable: tools } });
  expect(proxyRequestForTool('oracle_tools', { action: 'set', tools })).toMatchObject({ method: 'POST', path: '/api/settings/tools/toggle', body: { set: tools } });
});
