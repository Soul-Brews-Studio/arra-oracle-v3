// `matched` counts keyword matches only, never the neighbours of meaning search, and no other answer has the field (#3466).
import { expect, test } from 'bun:test';
import { control, putAll, rawHttp, rawMcp } from '@tests/_support/thai-words-kit.ts';

putAll({ one: 'sorrel by the gate', two: 'sorrel by the wall', near: 'a note about rain' });
const NEW_FIELDS = ['matched', 'matchedCapped'];

for (const space of [undefined, 'home']) {
  test(`hybrid, space ${space}: a word in no note matched 0, though meaning search gives neighbours`, async () => {
    control.hits = [['near', 0.8]];
    const body = await rawHttp('zyzzyva', {}, space);
    expect(body.results.length).toBeGreaterThan(0);
    expect(body.total).toBeGreaterThan(0);
    expect(body.matched).toBe(0);
  });

  test(`hybrid, space ${space}: the neighbours are not counted beside the matches`, async () => {
    control.hits = [['near', 0.8]];
    const body = await rawHttp('sorrel', {}, space);
    expect(body.total).toBe(3);
    expect(body.matched).toBe(2);
    expect(body).not.toHaveProperty('matchedCapped');
  });
}

test('all spaces and the oracle_search tool have no new field', async () => {
  control.hits = [['near', 0.8]];
  for (const body of [await rawHttp('sorrel', {}, '*'), await rawMcp('sorrel')]) {
    for (const field of NEW_FIELDS) {
      expect(body).not.toHaveProperty(field);
      expect(body.metadata ?? {}).not.toHaveProperty(field);
    }
  }
});
