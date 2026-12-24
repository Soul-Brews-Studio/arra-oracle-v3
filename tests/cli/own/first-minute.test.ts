/** The first minute of somebody who has notes in a folder and no arra: one command reads them, the next one answers, a third keeps something new. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('first-minute');
here.put('notes/2026-03-22.md', 'The wifi at the beach house is called BaanTalay.\n');
here.put('notes/2026-03-02.md', 'แม่แพ้กุ้งกับปู กินแล้วผื่นขึ้นทั้งตัว\n');

describe('an arra of your own', () => {
  test('a folder is read, and nothing in it is changed', async () => {
    const before = fs.readdirSync(path.join(here.home, 'notes'));
    const { code, out } = await here.arra(['notes']);
    expect(out).toContain('Read ~/notes: 2 notes.');
    expect(code).toBe(0);
    expect(fs.readdirSync(path.join(here.home, 'notes'))).toEqual(before);
  });

  test('a question is answered with the words of the note, its day and its file', async () => {
    const { code, out } = await here.arra(['what', 'is', 'the', 'wifi', 'at', 'the', 'beach', 'house', 'called']);
    expect(out).toContain('The wifi at the beach house is called BaanTalay.');
    expect(out).toContain('~/notes/2026-03-22.md, 22 Mar 2026');
    expect(code).toBe(0);
  });

  test('what is remembered is a file of its own and is found', async () => {
    expect((await here.arra(['remember', 'the', 'ladder', 'is', "at", "Ton's", 'house'])).out).toStartWith('Kept.');
    expect(fs.readdirSync(path.join(here.root, 'told'))).toHaveLength(1);
    expect((await here.arra(['where', 'is', 'the', 'ladder'])).out).toContain("the ladder is at Ton's house");
  });

  test('what was never told is said to be unknown', async () => {
    const { out, code } = await here.arra(['passport', 'number']);
    expect(out).toContain('I have no note about that.');
    expect(code).toBe(1);
  });

  test('the live port was asked for nothing but whether an arra is there', () => {
    expect(new Set(here.refused())).toEqual(new Set(['/api/v1/ping']));
  });
});
