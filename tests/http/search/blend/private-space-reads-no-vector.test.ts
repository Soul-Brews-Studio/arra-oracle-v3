// A private space is keyword only until it has a vector store of its own (#3436). The blend gets no meaning list for it:
// the store is never asked, no hit carries a vector part, and the order is the keyword list's, over both doors (#3521).
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, space, store } from './_fixture.ts';

process.env.ORACLE_PRIVATE_SPACES = 'vault-c';
space('vault-c');
note('p-strong', 'kestrel kestrel nest box', 'vault-c');
note('p-weak', 'a kestrel over the long meadow by the old mill road', 'vault-c');
note('p-other', 'meadow mowing dates', 'vault-c');
store.near = [['p-other', far(0.9)], ['p-weak', far(0.8)], ['p-strong', far(0.2)]]; // what a shared store would say, if it were asked

for (const [door, ask] of [['HTTP', http], ['MCP', mcp]] as const) {
  test(`${door}: hybrid in a private space is the keyword order, and no vector is read`, async () => {
    store.asked = 0;
    const hits = await ask('kestrel', 'vault-c');
    expect(store.asked).toBe(0);
    expect(ids(hits)).toEqual(['p-strong', 'p-weak']);
    for (const hit of hits as Array<Record<string, unknown>>) {
      expect(hit.source).toBe('fts');
      expect(hit.distance).toBeUndefined();
      expect(hit.vectorScore).toBeUndefined();
    }
  });
}
