/** `arra again --back`, typed as `again` printed it: the index of before is used again, and typing it once more undoes that. What was forgotten stays so. */
import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { change, dataDir, goBack, look, notesIn, toType } from '@tests/_support/own-index.ts';

const embedder = madeUpEmbedder(), here = ownArra('back', { embedder: embedder.url });
afterAll(() => embedder.stop());
const KEY = "source_file LIKE '%/key.md'", usage = () => look<{ n: number }>(here, `SELECT usage_count AS n FROM oracle_documents WHERE ${KEY}`)[0]?.n;

describe('again --back', () => {
  test('nothing to go back to: it says so', async () => {
    here.put('notes/key.md', 'The spare key is with Muai.\n');
    here.put('more/bees.md', 'The bees live behind the barn.\n');
    await here.arra(['notes']);
    await here.arra(['more']);
    const { code, out } = await goBack(here);
    expect(out).toBe('I changed nothing. There is no index of before to go back to.\n');
    expect(code).toBe(1);
  });

  test('the index of before is used again, its words and its vectors, and what changed since is read at the next question', async () => {
    change(here, `UPDATE oracle_documents SET usage_count = 41 WHERE ${KEY}`);
    const { out } = await here.arra(['again']);
    expect(out).toContain('The index of before lies in ~/arra/.arra/before/');
    expect(toType(out)).toBe('arra again --back');
    // The index of now loses a note, words and vector, and its file comes back while nobody looks: from here on the two can be told apart.
    const key = path.join(here.home, 'notes/key.md'), away = path.join(here.home, 'key.md');
    fs.renameSync(key, away);
    await here.arra([]);
    fs.renameSync(away, key);
    expect(notesIn(here)).toEqual(['bees.md']);
    here.put('notes/boat.md', 'The boat is green.\n');

    const { code, out: back } = await goBack(here);
    expect(back).toMatch(/^I went back to the index I put aside (?:just now|1 minute ago) \(\d{1,2} \w{3} \d{4}, \d\d:\d\d\): 2 notes\.\n/);
    expect(back).toContain('What changed in your files since then I read at your next question.\nTo undo that:\n   arra again --back\n');
    expect(code).toBe(0);
    expect(usage()).toBe(41);
    expect((await here.arra(['what', 'colour', 'is', 'the', 'boat'])).out).toContain('The boat is green.');
    expect((await here.arra(['กุญแจสำรองอยู่ไหน'])).out).toContain('The spare key is with Muai.'); // no word in common: found by its vector
  });

  test('typed once more it is undone', async () => {
    expect((await goBack(here)).code).toBe(0);
    expect(notesIn(here)).toEqual(['bees.md']);
    expect(fs.readdirSync(path.join(dataDir(here), 'before'))).toHaveLength(1);
  });

  test('a folder that was forgotten since stays forgotten, for words and for meaning', async () => {
    await here.arra(['forget', 'more']);
    expect((await goBack(here)).out).toContain(': 2 notes.\n');
    expect(notesIn(here)).toEqual(['boat.md', 'key.md']);
    const { out } = await here.arra(['where', 'do', 'the', 'bees', 'live']);
    expect(out).not.toContain('barn');
    expect((await goBack(here)).code).toBe(0);
    expect(notesIn(here)).not.toContain('bees.md');
  });

  test('two folders of one name, named again the other way round since: their notes have other names in the index now, and each is there once', async () => {
    const own = ownArra('back-namesakes'), yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const old = { preload: path.resolve(import.meta.dir, '../../_support/no-change-time.ts') }; // a file that changed just now is read again anyway
    for (const [file, text] of [['a/notes/kiln.md', 'The kiln is 900 degrees hot.'], ['b/notes/boat.md', 'The boat is green.']] as const) {
      fs.utimesSync(own.put(file, `${text}\n`), yesterday, yesterday);
    }
    const names = () => look<{ f: string }>(own, 'SELECT source_file AS f FROM oracle_documents ORDER BY 1').map((row) => row.f);
    for (const line of [['a/notes'], ['b/notes'], ['again']]) await own.arra(line, old);
    expect(names()).toEqual(['mine/b/notes/boat.md', 'mine/notes/kiln.md']);
    for (const line of [['forget', 'a/notes'], ['forget', 'b/notes'], ['b/notes'], ['a/notes']]) await own.arra(line, old);
    expect(names()).toEqual(['mine/a/notes/kiln.md', 'mine/notes/boat.md']);
    expect((await goBack(own)).code).toBe(0);
    expect((await own.arra(['how', 'hot', 'is', 'the', 'kiln'], old)).out).toContain('The kiln is 900 degrees hot.\n   ~/a/notes/kiln.md');
    expect(names()).toEqual(['mine/a/notes/kiln.md', 'mine/notes/boat.md']);
  });
});
