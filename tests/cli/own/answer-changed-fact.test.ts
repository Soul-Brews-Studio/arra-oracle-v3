/** A fact that changed: the newer note is said first, whichever of the two the search finds first, and the older one stands under it with its day. */
import { afterAll, describe, expect, test } from 'bun:test';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), byMeaning = ownArra('changed', { embedder: embedder.url }), byWords = ownArra('changed-words');
afterAll(() => embedder.stop());

describe.each([['with an embedder', byMeaning], ['by words alone', byWords]] as const)('%s', (_, here) => {
  test('the newer one first, the older one under it, both with their days', async () => {
    here.put('notes/2026-03-03.md', 'The gym costs 900 baht a month.\n');
    here.put('notes/2026-07-12.md', 'The gym costs 1,100 baht a month from August.\n');
    here.put('notes/2026-02-01.md', 'The water man comes on Thursday morning.\n');
    here.put('notes/2026-05-20.md', 'We moved it: the water man comes on Saturday morning now, not on Thursday.\n');
    await here.arra(['notes']);
    expect((await here.arra(['what does the gym cost a month'])).out).toBe([
      'The gym costs 1,100 baht a month from August.', `   ~/notes/2026-07-12.md, ${day('12 July')}`,
      `Before that, on ${day('3 March')}: The gym costs 900 baht a month.`, ''].join('\n'));
  });

  test('also when the newer one is nearer to the question by itself', async () => {
    here.put('notes/2026-01-05.md', 'A ticket for the pool costs 80 baht, said Nid and Ton at the gate.\n');
    here.put('notes/2026-06-05.md', 'A ticket for the pool costs 100 baht now.\n');
    await here.arra(['notes']);
    const { out } = await here.arra(['what does a ticket for the pool cost']);
    expect(out).toStartWith('A ticket for the pool costs 100 baht now.\n');
    expect(out).toContain(`Before that, on ${day('5 January')}: A ticket for the pool costs 80 baht, said Nid and Ton at the gate.`);
  });

  test('also when the older one is nearer', async () => {
    const { out } = await here.arra(['when does the water man come on Thursday']);
    expect(out).toContain('We moved it: the water man comes on Saturday morning now, not on Thursday.\n');
    expect(out.indexOf('Saturday')).toBeLessThan(out.indexOf(`Before that, on ${day('1 February')}: The water man comes on Thursday morning.`));
  });
});

describe.each([
  ['with an embedder', byMeaning, 'The gym on the corner costs 1,100 now.\n   ~/notes/'],
  ['by words alone', byWords, 'The gym on the corner costs 900 baht a month.\n   ~/notes/'],
] as const)('%s, a newer one that lacks a word of the question', (_, here, first) => {
  test('goes first when it comes about as near to the question, which words cannot tell; the other one stands under it', async () => {
    here.put('notes/2026-03-03.md', 'The gym on the corner costs 900 baht a month.\n');
    here.put('notes/2026-07-12.md', 'The gym on the corner costs 1,100 now.\n');
    await here.arra(['notes']);
    const { out } = await here.arra(['what does the gym on the corner cost a month']);
    expect(out).toStartWith(first);
    expect(out).toContain(here === byMeaning ? `Before that, on ${day('3 March')}: ` : `Newer, and much like it (${day('12 July')}): `);
  });
});

describe('a newer one without any word of the question', () => {
  const put = async (here: typeof byWords) => {
    here.put('notes/2026-02-02.md', 'The spare key of the beach house is with Auntie Muai next door.\n');
    here.put('notes/2026-08-08.md', 'The beach house: Auntie Muai next door has moved away.\n');
    await here.arra(['notes']);
    return (await here.arra(['where is the spare key'])).out;
  };
  const older = 'The spare key of the beach house is with Auntie Muai next door.\n';

  test('is shown under the older one when the two are very much alike', async () => {
    const out = await put(byMeaning);
    expect(out).toStartWith(older);
    expect(out).toContain(`Newer, and much like it (${day('8 August')}): The beach house: Auntie Muai next door has moved away.`);
  });

  test('but not by words alone', async () => {
    const out = await put(byWords);
    expect(out).toStartWith(older);
    expect(out).not.toContain('has moved away');
  });
});

test('asked in the other language: the older one is no other thing that could be meant, so the answer is sure', async () => {
  byMeaning.put('notes/2026-04-04.md', 'The house wifi is called BaanTalay.\n');
  byMeaning.put('notes/2026-09-09.md', 'The house wifi is called BaanSuan now.\n');
  await byMeaning.arra(['notes']);
  expect((await byMeaning.arra(['ไวไฟบ้าน'])).out).toStartWith('The house wifi is called BaanSuan now.\n');
});

describe.each([['with an embedder', byMeaning], ['by words alone', byWords]] as const)('%s, on one day', (_, here) => {
  test('what is told later counts, the clock of a file does not: a copied folder is written within one second', async () => {
    here.put('home/a.md', 'The parking garage costs 40 baht an hour.\n');
    here.put('home/b.md', 'The parking garage costs 60 baht an hour now.\n');
    await here.arra(['home']);
    const { out } = await here.arra(['what does the parking garage cost an hour']);
    expect(out).toContain('40 baht');
    expect(out).toContain('60 baht');
    expect(out).not.toMatch(/Before that|Newer/);

    await here.arra(['remember', 'The parking garage costs 80 baht an hour now.']);
    const later = (await here.arra(['what does the parking garage cost an hour'])).out;
    expect(later).toMatch(/The parking garage costs 80 baht an hour now\.\n +you told me today at \d\d:\d\d\n +Before that, today at /);
  });
});

/** The year is said when it is not this one. */
function day(words: string): string { return new Date().getFullYear() === 2026 ? words : `${words} 2026`; }
