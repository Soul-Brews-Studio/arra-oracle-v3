/**
 * Every row of the table of words, typed as a person types it, in English and in Thai: what is looked at is what came of it, not how it was said. (What each
 * line is taken for, in all its forms: tests/unit/own/hear.test.ts.)
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { indexFile } from '@tests/_support/own-index.ts';

const here = ownArra('each-row'), there = ownArra('each-row-there'), told = path.join(here.root, 'told');
const notes = () => (fs.existsSync(told) ? fs.readdirSync(told).map((name) => fs.readFileSync(path.join(told, name), 'utf8')) : []);
const answers = async (question: string) => (await here.arra([question])).out;
const does = async (words: string[]) => { const { code, out, err } = await here.arra(words); expect([words, code, err]).toEqual([words, 0, '']); return out; };

beforeAll(() => {
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  here.put('งาน/2026-03-22.md', 'รหัสไวไฟที่บ้านทะเลคือ BaanTalay\n');
});

describe('arra <folder>', () => {
  test('reads it', async () => {
    await does([path.join(here.home, 'notes')]);
    expect(await answers('where is the spare key')).toContain('The spare key is with Auntie Muai.');
  });
  test('อ่าน does, too', async () => {
    await does(['อ่าน', '~/งาน']);
    expect(await answers('รหัสไวไฟบ้านทะเล')).toContain('BaanTalay');
  });
});

describe('a question', () => {
  test.each(['where is the spare key', 'ask where is the spare key', 'please tell me where the spare key is'])('%s', async (line) => {
    expect(await does(line.split(' '))).toStartWith('The spare key is with Auntie Muai.\n   ~/notes/2026-03-05.md');
  });
  test('ในภาษาไทย', async () => expect(await does(['บอกหน่อยว่ารหัสไวไฟบ้านทะเลคืออะไร'])).toContain('BaanTalay'));
});

describe('arra remember', () => {
  const LINES = [['remember the well is dry', 'the well is dry'], ['จำไว้ว่า ช่างประปาชื่อลุงชัย', 'ช่างประปาชื่อลุงชัย'], ['จดไว้ ซื้อนม', 'ซื้อนม']];
  test.each(LINES)('%s', async (line, kept) => {
    await does(line!.split(' '));
    expect(notes().filter((note) => note.includes(kept!))).toHaveLength(1);
  });
});

describe('arra forget', () => {
  const LINES = [['forget that', 'how is the well', 'the well is dry'], ['ลืมอันนั้น', 'ช่างประปาชื่ออะไร', 'ช่างประปาชื่อลุงชัย']];
  test.each(LINES)('%s: the note that was shown is taken out', async (line, question, note) => {
    expect(await answers(question!)).toContain(note!);
    await does(line!.split(' '));
    expect(notes().filter((one) => one.includes(note!))).toEqual([]);
  });
  test('a folder is no longer read, and is still there', async () => {
    await does(['forget', '~/notes']);
    expect(await answers('where is the spare key')).not.toContain('Auntie Muai');
    expect(fs.readdirSync(path.join(here.home, 'notes'))).toEqual(['2026-03-05.md']);
    await does(['notes']);
  });
  test('ลืม does, too', async () => {
    await does(['ลืม', '~/งาน']);
    expect(await answers('รหัสไวไฟบ้านทะเล')).not.toContain('BaanTalay');
  });
});

describe('arra again', () => {
  const index = () => fs.statSync(indexFile(here)).ino;
  test.each(['again', 'เริ่มใหม่'])('%s makes a new index', async (word) => {
    const before = index();
    await does([word]);
    expect(index()).not.toBe(before);
    expect(await answers('where is the spare key')).toContain('Auntie Muai');
  });
  test('again --back takes the one before', async () => {
    const now = index();
    await does(['again', '--back']);
    expect(index()).not.toBe(now);
    expect(await answers('where is the spare key')).toContain('Auntie Muai');
  });
});

test('arra pack ~/notes makes one file, and arra <file> reads it on another machine', async () => {
  await does(['pack', '~/notes']);
  const pack = fs.readdirSync(here.home).find((name) => name.endsWith('.arra-notes'))!;
  fs.copyFileSync(path.join(here.home, pack), path.join(there.home, pack));
  expect((await there.arra([pack])).code).toBe(0);
  expect((await there.arra(['where is the spare key'])).out).toContain('The spare key is with Auntie Muai.');
});

test('arra friend measures, and is not taken for a question', async () => {
  const { code, out } = await here.arra(['friend']);
  expect(out).not.toContain('I found no note about that');
  expect(out.split('\n').length).toBeGreaterThan(5);
  expect(code).toBe(0);
}, 60_000);
