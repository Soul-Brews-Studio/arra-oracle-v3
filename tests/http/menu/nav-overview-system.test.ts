/** The default menu (2026-12-21): Overview opens on Activity at '/', then Pulse; System opens on Summary. */
import { beforeEach, expect, test } from 'bun:test';
import { createRoutes } from '@/routes/menu/routes.gen.ts';
import { setSetting } from '@/db/index.ts';
import { NAV_SETTING } from '@/menu/nav-store.ts';
import { requestJson } from './_helpers.ts';

const app = createRoutes();
beforeEach(() => setSetting(NAV_SETTING, null));

test('overview is Activity "/" then Pulse; system is Summary first, then Status, Metrics, Storage, Audit log', async () => {
  const { json } = await requestJson(app, 'GET', '/api/menu/nav');
  const tabs = (key: string) => json.sections.find((s: { key: string }) => s.key === key).tabs.map((t: { label: string; path: string }) => `${t.label} ${t.path}`);
  expect(tabs('overview')).toEqual(['Activity /', 'Pulse /pulse']);
  expect(tabs('system')).toEqual(['Summary /system/summary', 'Status /status', 'Metrics /tools/metrics', 'Storage /storage', 'Audit log /audit']);
  expect(json.sections.find((s: { key: string }) => s.key === 'overview').tabs[0].also).toEqual(['/activity']);
});
