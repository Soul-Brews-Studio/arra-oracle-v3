// The server seeds a plugin's menu entries into the database at start. Off, no menu read shows them; on again, they are back as a person left them.
import { afterEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { savePluginChoice } from '@/catalog/state.ts';
import { db, menuItems } from '@/db/index.ts';
import { offKit, NAME, type OffKit } from './kit.ts';

let kit: OffKit;
afterEach(async () => { await kit.close(); });
const READS = ['/api/menu', '/api/menu?page=1&limit=100', '/api/menu/items', '/api/menu/tree', '/api/menu/search?q=zz'];

test('every menu read follows the switch', async () => {
  kit = await offKit();
  const shown = async () => Promise.all(READS.map(async (path) => { const res = await kit.ask('GET', path); return [path, res.status, (await res.text()).includes('/zz-switch')]; }));
  const all = (seen: boolean) => READS.map((path) => [path, 200, seen]);
  expect(await shown()).toEqual(all(true));
  db.update(menuItems).set({ label: 'ZZ by hand', touchedAt: new Date() }).where(eq(menuItems.path, '/zz-switch')).run();
  savePluginChoice(NAME, { enabled: false });
  expect(await shown()).toEqual(all(false));
  savePluginChoice(NAME, { enabled: true });
  expect(await shown()).toEqual(all(true));
  expect(await (await kit.ask('GET', '/api/menu/search?q=zz')).text()).toContain('ZZ by hand');
});
