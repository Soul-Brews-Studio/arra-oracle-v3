// #3328: arra_supersede with no tenant named (MCP stdio, MCP HTTP with no header, the plugin SDK) matched ids in ANY
// tenant, so a default-tenant caller could supersede a pair of another tenant's notes. (A cross-tenant PAIR was already
// stopped by the 0032 supersede trigger; a pair inside one other tenant was not.) No tenant = the default tenant (#3313).
import { expect, test } from 'bun:test';
import { runSupersede, seed, supersededBy, dbMod } from './_kit.ts';

test('no tenant: superseding a note of another tenant with a note of that tenant is "not found", untouched', () => {
  seed('a-old', 'acme');
  seed('a-new', 'acme');
  expect(() => runSupersede(dbMod.db, { oldId: 'a-old', newId: 'a-new' })).toThrow(/Old document not found: a-old/);
  expect(supersededBy('a-old')).toBeNull();
});
