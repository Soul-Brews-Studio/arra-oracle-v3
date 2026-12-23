// The doors spell the acronyms of a question out before they search. Those words are not the asker's: a note that holds what
// was typed holds the whole question, whatever it does not say of the spelled-out forms (#3521).
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, space, store } from './_fixture.ts';

const right = 'CORS headers of the gateway are set in one place';
const others = Array.from({ length: 9 }, (_, i) => `gateway notes ${i}: how a request is passed on and which headers it keeps`);
space('gate');
for (const [tenant, mark] of [[undefined, ''], ['gate', 's-']] as const) {
  note(`${mark}right`, right, tenant);
  others.forEach((text, i) => note(`${mark}other-${i}`, text, tenant));
  note(`${mark}spelled-out`, 'Cross-Origin Resource Sharing: what a browser asks first', tenant);
}
/** The right note stands last in the meaning list: only what it holds of the question can bring it to the front. */
const near = (mark: string) => { store.near = [...others.map((_, i): [string, number] => [`${mark}other-${i}`, far(0.6 - i * 0.002)]), [`${mark}right`, far(0.57)]]; };

test('the note that says the acronym comes first through every door, as if nothing had been spelled out', async () => {
  for (const [tenant, mark] of [[undefined, ''], ['gate', 's-']] as const) {
    near(mark);
    const [byHttp, byTool] = [await http('CORS headers', tenant), await mcp('CORS headers', tenant)];
    expect(byHttp[0]!.id, `http ${tenant}`).toBe(`${mark}right`);
    expect(ids(byTool), `mcp ${tenant}`).toEqual(ids(byHttp));
  }
});

test('a note that only spells it out holds the acronym too', async () => {
  near('');
  store.near = [...store.near, ['spelled-out', far(0.565)]];
  const found = await http('CORS');
  expect(ids(found).slice(0, 2).sort()).toEqual(['right', 'spelled-out']);
  expect(ids(await mcp('CORS'))).toEqual(ids(found));
});

test('a question that spells it out finds the note that says the acronym, with a hyphen and without', async () => {
  const words = [['database backup', 'DB backup runs at night'], ['cross-origin preflight', 'CORS preflight is answered by the proxy'], ['full text search tokenizer', 'the FTS tokenizer cuts words at signs']] as const;
  for (const [k, [question, text]] of words.entries()) {
    note(`short-${k}`, text);
    const common = question.split(' ').at(-1)!;
    for (let i = 0; i < 12; i++) note(`common-${k}-${i}`, `${common} of another thing ${k} ${i}`);
    for (let i = 0; i < 6; i++) note(`close-${k}-${i}`, `close in meaning ${k} ${i}`);
    store.near = [...Array.from({ length: 6 }, (_, i): [string, number] => [`close-${k}-${i}`, far(0.62 - i * 0.01)]), [`short-${k}`, far(0.5)], [`common-${k}-0`, far(0.45)]];
    expect((await http(question))[0]!.id, `http ${question}`).toBe(`short-${k}`);
    expect((await mcp(question))[0]!.id, `mcp ${question}`).toBe(`short-${k}`);
  }
});
