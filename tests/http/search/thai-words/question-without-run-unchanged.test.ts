/**
 * #3436, #3455: a question with no Thai run of several words has nothing to append (English, a number, single Thai words):
 * its answer is the same JSON with and without the feature. Also: a note that says no more than the filler ("does not
 * work") does not pass the note asked for.
 */
import { beforeEach, expect, test } from 'bun:test';
import { SURFACES, control, hub, others, putAll, rawHttp, rawMcp, withoutWords } from '@tests/_support/thai-words-kit.ts';

putAll({
  nginx: 'nginx บอกว่า port 8443 ซ้ำกับบริการอื่น เกิด conflict ตอน reload แก้ด้วยการย้ายไปใช้ port ใหม่',
  scissors: 'กรรไกรขึ้นสนิม แช่น้ำส้มสายชูแล้วขัด',
  oven: 'เตาอบไม่ทำงาน ต้องเปลี่ยนฟิวส์',
  fan: 'พัดลมไม่ทำงาน',
  lamp: 'โคมไฟไม่ทำงาน ไม่ทำงานเลย',
  blackout: 'ถ้าไฟดับต้องทำอย่างไร',
  ...others(60),
});
beforeEach(() => { control.hits = [['oven', 0.6], ['nginx', 0.5]]; });

for (const [question, first] of [['nginx port 8443 ไม่ทำงาน', 'nginx'], ['กรรไกร สนิม ต้องทำอย่างไร', 'scissors']]) {
  for (const name of ['http', 'space', 'private', 'mcp'] as const) test(`${name}: "${question}" finds ${first} first`, async () => {
    expect((await SURFACES[name](question, { mode: 'fts' })).ids[0]).toBe(first);
  });
}

const QUESTIONS = ['nginx port 8443', 'port conflict on reload', 'nginx กรรไกร', 'กรรไกร', 'port-8443', 'API url', '???', 'กรรไกร สนิม'];
/** Usage counters move and timers differ; nothing else may. */
const steady = (body: unknown) => JSON.stringify(body, (key, value) => (key === 'searchTime' ? 0 : value));
for (const question of QUESTIONS) test(`"${question}" is answered with the same JSON as without the words`, async () => {
  for (const mode of ['hybrid', 'fts', 'vector']) {
    for (const params of [{ mode }, { mode, limit: 2, offset: 1, sort: 'newest' }, { mode, asOf: '2026-01-01' }]) {
      for (const space of [undefined, 'home', 'vaultx', '*']) {
        const run = async () => steady(await rawHttp(question, params, space));
        expect(await run()).toBe(await withoutWords(run));
      }
      const run = async () => steady(await rawMcp(question, params));
      expect(await run()).toBe(await withoutWords(run));
    }
  }
  if (question !== '???') expect(await hub(question)).toEqual(await withoutWords(() => hub(question)));
});
