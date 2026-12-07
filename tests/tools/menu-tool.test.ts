/** oracle_menu / oracle_menu_set, embedded: the same /api/menu/nav routes, in-process. */
import { beforeEach, expect, test } from 'bun:test';
import { setSetting } from '../../src/db/index.ts';
import { NAV_SETTING } from '../../src/menu/nav-store.ts';
import { handleMenu, handleMenuSet } from '../../src/tools/menu.ts';
import { mcpToolByName } from '../../src/tools/mcp-manifest.ts';
import { mcpRestMapByName } from '../../src/tools/mcp-rest-map.ts';
import type { ToolResponse } from '../../src/tools/types.ts';

const body = (response: ToolResponse) => JSON.parse(response.content[0].text);
beforeEach(() => setSetting(NAV_SETTING, null));

test('both tools are listed, and both map to /api/menu/nav for HTTP-proxy mode', () => {
  expect(mcpToolByName.get('oracle_menu')?.readOnly).toBe(true);
  expect(mcpToolByName.get('oracle_menu_set')?.readOnly).toBe(false);
  expect(mcpRestMapByName.get('oracle_menu')).toMatchObject({ method: 'GET', path: '/api/menu/nav' });
  expect(mcpRestMapByName.get('oracle_menu_set')).toMatchObject({ method: 'POST', path: '/api/menu/nav', body: 'args' });
});

test('oracle_menu_set saves a menu that oracle_menu then reads back', async () => {
  const sections = [{ key: 'search', label: 'Find', tabs: [{ label: 'Search', path: '/search' }, { label: 'Ask', path: '/ask' }] }];
  expect((await handleMenuSet({ sections })).isError).toBeUndefined();
  const read = body(await handleMenu());
  expect(read.source).toBe('custom');
  expect(read.outline).toBe('1. Find [search]: Search /search · Ask /ask');
});

test('a bad menu comes back as an error and changes nothing', async () => {
  const bad = await handleMenuSet({ sections: [{ key: 'x', label: 'X', tabs: [{ label: 'Out', path: 'https://example.com' }] }] });
  expect(bad.isError).toBe(true);
  expect(body(bad).error).toContain('sections[0].tabs[0].path');
  expect(body(await handleMenu()).source).toBe('default');
});

test('reset brings the default back', async () => {
  await handleMenuSet({ sections: [{ key: 'one', label: 'One', tabs: [{ label: 'Home', path: '/' }] }] });
  expect(body(await handleMenuSet({ reset: true })).source).toBe('default');
});
