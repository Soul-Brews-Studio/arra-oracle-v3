/**
 * The one-time move of saved plugin_state and studio_nav ids to the plugin `views` (src/catalog/migrate-views.ts).
 * Pure function first, then the settings wrapper over an in-memory fake: nothing here opens a database file, and
 * nothing may ever reach the live one.
 */
import { describe, expect, test } from 'bun:test';
import { BACKUP_SETTING, migrateViews, migrateViewsSettings, type SettingsIo } from '@/catalog/migrate-views.ts';

const LIVE_STATE = { map: { enabled: true }, planets: { enabled: true }, map3d: { enabled: false }, graph3d: { enabled: false } };
const tab = (id: string, extra: Record<string, unknown> = {}) => ({ id, ...extra });
const LIVE_NAV = {
  v: 2,
  hidden: ['map:/map'],
  sections: [
    { key: 'overview', label: 'Overview', tabs: [tab('dashboard:/')] },
    { key: 'memory', label: 'Memory', tabs: [
      tab('time-travel:/map?view=time'), tab('brain-view:/map?view=brain'), tab('brain-wasm:/map?view=brain-wasm'), tab('canvas:/canvas'),
      tab('memory-tiers:/memory'), tab('knowledge:/learn'), tab('oracle-dig:/oracle-dig'), tab('planets:/map?view=planets'),
    ] },
  ],
};
const memoryIds = (nav: unknown) => (nav as typeof LIVE_NAV).sections[1].tabs.map((t) => t.id);

describe('the live-shaped input', () => {
  const out = migrateViews(LIVE_STATE, LIVE_NAV);

  test('plugin_state: old keys gone, the two off views are switches of `views`', () => {
    expect(out.state).toEqual({ views: { config: { map3dEnabled: false, graph3dEnabled: false } } });
  });

  test('studio_nav: the planets tab id changes in place, the three off tabs are hidden', () => {
    expect(memoryIds(out.nav)).toEqual([
      'time-travel:/map?view=time', 'brain-view:/map?view=brain', 'brain-wasm:/map?view=brain-wasm', 'canvas:/canvas',
      'memory-tiers:/memory', 'knowledge:/learn', 'oracle-dig:/oracle-dig', 'views:/map?view=planets',
    ]);
    expect((out.nav as typeof LIVE_NAV).hidden).toEqual(['views:/map', 'views:/map?view=map3d', 'views:/map?view=graph3d']);
    expect((out.nav as typeof LIVE_NAV).v).toBe(2);
  });

  test('the backup holds the four old entries and the old ids seen', () => {
    expect(out.changed).toBe(true);
    expect(out.backup).toEqual({ plugin_state: LIVE_STATE, studio_nav_ids: ['planets:/map?view=planets', 'map:/map'] });
  });

  test('run twice: the second run changes nothing and returns the same rows', () => {
    const again = migrateViews(out.state, out.nav);
    expect(again.changed).toBe(false);
    expect(again.backup).toBeNull();
    expect(again.state).toEqual(out.state);
    expect(again.nav).toEqual(out.nav);
  });
});

describe('nothing to migrate', () => {
  test.each([
    ['no rows', undefined, undefined],
    ['other plugins and ids only', { forum: { enabled: false } }, { v: 2, hidden: ['forum:/forum'], sections: [{ key: 'w', label: 'W', tabs: [tab('forum:/forum')] }] }],
    ['already migrated', { views: { config: { map3dEnabled: false } } }, { v: 2, hidden: ['views:/map'], sections: [{ key: 'm', label: 'M', tabs: [tab('views:/map?view=planets')] }] }],
  ])('%s: changed false, no backup', (_name, state, nav) => {
    const out = migrateViews(state, nav);
    expect(out.changed).toBe(false);
    expect(out.backup).toBeNull();
    expect(out.state).toBe(state);
    expect(out.nav).toBe(nav);
  });
});

describe('an existing views entry wins', () => {
  test('its settings are kept key by key; the old value goes to the backup only, its switch is not touched', () => {
    const state = { views: { enabled: true, config: { map3dSpread: 12 } }, map3d: { enabled: false, config: { spread: 6, limit: 800, bogus: 1 } } };
    const out = migrateViews(state, undefined);
    expect(out.state).toEqual({ views: { enabled: true, config: { map3dSpread: 12, map3dEnabled: false, map3dLimit: 800 } } });
    expect(out.backup?.plugin_state).toEqual({ map3d: state.map3d });
  });

  test('a views entry that is not an object is left as it is (and the old keys stay for the next start)', () => {
    const state = { views: 'oops', map3d: { enabled: false } };
    const out = migrateViews(state, undefined);
    expect(out.state).toBe(state);
    expect(out.stateChanged).toBe(false);
  });
});

describe('settings are renamed, defaults are not invented', () => {
  test('map3d and graph3d keys, numbers only', () => {
    const out = migrateViews({ map3d: { config: { spread: 9, limit: 1000, spin: 0.001 } }, graph3d: { config: { radius: 7, spin: 0.002 } }, planets: { config: { spin: 1 } } }, undefined);
    expect(out.state).toEqual({ views: { config: { map3dSpread: 9, map3dLimit: 1000, map3dSpin: 0.001, graph3dRadius: 7, graph3dSpin: 0.002 } } });
    expect(migrateViews({ map3d: { config: { spread: 'wide' } } }, undefined).state).toEqual({});
  });

  test('enabled true adds nothing: every view stays on by default', () => {
    expect(migrateViews({ map: { enabled: true }, planets: { enabled: true } }, undefined).state).toEqual({});
  });
});

describe('all four off', () => {
  test('views is off and every id is hidden', () => {
    const off = { map: { enabled: false }, planets: { enabled: false }, map3d: { enabled: false }, graph3d: { enabled: false } };
    const out = migrateViews(off, { v: 2, hidden: [], sections: [{ key: 'm', label: 'M', tabs: [tab('planets:/map?view=planets')] }] });
    expect((out.state as { views: { enabled: boolean } }).views.enabled).toBe(false);
    expect((out.nav as { hidden: string[] }).hidden).toEqual(['views:/map', 'views:/map?view=planets', 'views:/map?view=map3d', 'views:/map?view=graph3d']);
  });

  test('three off is not off: the switch of views stays on', () => {
    const out = migrateViews({ map: { enabled: false }, planets: { enabled: false }, map3d: { enabled: false } }, undefined);
    expect((out.state as { views: { enabled?: boolean } }).views.enabled).toBeUndefined();
  });
});

describe('a nav a user has edited', () => {
  test('label, path and also are kept; a duplicate old id is dropped after the first; custom tabs and other ids are untouched', () => {
    const nav = {
      v: 2, hidden: ['map:/map', 'map:/map', 'custom:/mine'],
      sections: [{ key: 'm', label: 'Memory', tabs: [
        tab('planets:/map?view=planets', { label: 'Orbits', also: ['/planets'] }),
        tab('custom:/mine', { label: 'Mine', path: '/mine' }),
        tab('planets:/map?view=planets', { label: 'Again' }),
        tab('map3d:/map?view=map3d', { path: '/map?view=map3d' }),
      ] }, { key: 'x', label: 'X', tabs: [tab('map3d:/map?view=map3d')] }],
    };
    const out = migrateViews({ map3d: { enabled: true } }, nav);
    const result = out.nav as typeof nav;
    expect(result.sections[0].tabs).toEqual([
      { id: 'views:/map?view=planets', label: 'Orbits', also: ['/planets'] },
      { id: 'custom:/mine', label: 'Mine', path: '/mine' },
      { id: 'views:/map?view=map3d', path: '/map?view=map3d' },
    ]);
    expect(result.sections[1].tabs).toEqual([]);
    expect(result.hidden).toEqual(['views:/map', 'custom:/mine']);
  });

  test('an unrelated duplicate in hidden alone is not a reason to write', () => {
    const nav = { v: 2, hidden: ['a:/a', 'a:/a'], sections: [{ key: 'm', label: 'M', tabs: [tab('a:/a')] }] };
    expect(migrateViews(undefined, nav).changed).toBe(false);
  });
});

describe('rows that cannot be used are left alone, and nothing throws', () => {
  test.each([
    ['state is a string', 'oops'], ['state is an array', [1]], ['state is null', null], ['state is a number', 7],
  ])('%s', (_name, state) => {
    const out = migrateViews(state, undefined);
    expect(out.state).toBe(state);
    expect(out.changed).toBe(false);
  });

  test.each([
    ['not v2', { v: 1, hidden: ['map:/map'], sections: [] }], ['hidden missing', { v: 2, sections: [] }],
    ['a tab without an id', { v: 2, hidden: ['map:/map'], sections: [{ key: 'k', label: 'K', tabs: [{ label: 'x' }] }] }], ['an array (the old whole-menu form)', [{ key: 'a' }]],
    ['null', null], ['a string', 'x'],
  ])('a nav that fails asLayout: %s', (_name, nav) => {
    const out = migrateViews({ map3d: { enabled: false } }, nav);
    expect(out.nav).toBe(nav);
    expect(out.navChanged).toBe(false);
    expect(out.stateChanged).toBe(true);
  });
});

/** A settings table in memory that counts its writes. */
function fake(rows: Record<string, string>) {
  const writes: Array<[string, string | null]> = [];
  const io: SettingsIo = { get: (key) => rows[key] ?? null, set: (key, value) => { writes.push([key, value]); if (value === null) delete rows[key]; else rows[key] = value; } };
  return { io, writes, rows };
}
const AT = () => new Date('2026-12-08T10:00:00.000Z');

describe('the boot wrapper over the settings rows', () => {
  const start = () => fake({ plugin_state: JSON.stringify(LIVE_STATE), studio_nav: JSON.stringify(LIVE_NAV) });

  test('the first boot writes the backup, the nav and the state, in that order; the second boot writes nothing', () => {
    const f = start();
    expect(migrateViewsSettings(f.io, AT)).toEqual({ changed: true });
    expect(f.writes.map(([key]) => key)).toEqual([BACKUP_SETTING, 'studio_nav', 'plugin_state']);
    expect(JSON.parse(f.rows.plugin_state)).toEqual({ views: { config: { map3dEnabled: false, graph3dEnabled: false } } });
    expect(JSON.parse(f.rows.studio_nav).hidden).toEqual(['views:/map', 'views:/map?view=map3d', 'views:/map?view=graph3d']);
    expect(JSON.parse(f.rows[BACKUP_SETTING])).toEqual({
      at: '2026-12-08T10:00:00.000Z', plugin_state: LIVE_STATE, studio_nav_ids: ['planets:/map?view=planets', 'map:/map'],
    });
    f.writes.length = 0;
    expect(migrateViewsSettings(f.io, AT)).toEqual({ changed: false });
    expect(f.writes).toEqual([]);
  });

  test('nothing to migrate: no write and no backup row', () => {
    const f = fake({ plugin_state: JSON.stringify({ forum: { enabled: false } }) });
    expect(migrateViewsSettings(f.io, AT)).toEqual({ changed: false });
    expect(f.writes).toEqual([]);
    expect(f.rows[BACKUP_SETTING]).toBeUndefined();
  });

  test('a backup that exists is never overwritten', () => {
    const f = start();
    f.rows[BACKUP_SETTING] = '{"at":"first"}';
    migrateViewsSettings(f.io, AT);
    expect(f.rows[BACKUP_SETTING]).toBe('{"at":"first"}');
    expect(f.writes.map(([key]) => key)).toEqual(['studio_nav', 'plugin_state']);
  });

  test('rows that are not JSON, and a store that throws, are reported and never thrown', () => {
    const bad = fake({ plugin_state: '{not json', studio_nav: '[[' });
    expect(migrateViewsSettings(bad.io, AT)).toEqual({ changed: false });
    expect(bad.writes).toEqual([]);
    const broken: SettingsIo = { get: () => { throw new Error('database is locked'); }, set: () => {} };
    expect(migrateViewsSettings(broken, AT)).toEqual({ changed: false, error: 'database is locked' });
  });

  test('a run that stopped after the nav is finished by the next start (the old state keys are the marker)', () => {
    const f = start();
    const failing: SettingsIo = { get: f.io.get, set: (key, value) => { if (key === 'plugin_state') throw new Error('disk full'); f.io.set(key, value); } };
    expect(migrateViewsSettings(failing, AT).error).toBe('disk full');
    expect(JSON.parse(f.rows.plugin_state)).toEqual(LIVE_STATE);
    expect(migrateViewsSettings(f.io, AT)).toEqual({ changed: true });
    expect(JSON.parse(f.rows.plugin_state)).toEqual({ views: { config: { map3dEnabled: false, graph3dEnabled: false } } });
    expect(JSON.parse(f.rows.studio_nav).hidden).toEqual(['views:/map', 'views:/map?view=map3d', 'views:/map?view=graph3d']);
  });
});
