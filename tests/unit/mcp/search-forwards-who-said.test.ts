/** A proxied oracle_search forwards the who-said-it filters to GET /api/search (#3433). */
import { expect, test } from 'bun:test';
import { mcpRestMapByName } from '@/tools/mcp-rest-map.ts';
import { searchToolDef } from '@/tools/search/definition.ts';

test('the schema offers the four filters and the proxy carries them', () => {
  const entry = mcpRestMapByName.get('oracle_search');
  const forwarded = entry?.remoteable ? (entry.query ?? []).map((q) => q.arg) : [];
  for (const arg of ['said_by', 'room', 'said_after', 'said_before']) {
    expect(Object.keys(searchToolDef.inputSchema.properties)).toContain(arg);
    expect(forwarded).toContain(arg);
  }
});
