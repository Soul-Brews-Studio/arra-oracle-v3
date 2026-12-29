/** What was typed after `arra`, and what it is: a folder, a packed file, one of the few words, or a question. In doubt it is a question. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { hear, type Heard } from '@/own/hear.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const home = fs.realpathSync(tempDir('hear-'));
for (const folder of ['notes', 'Music', 'My Notes']) fs.mkdirSync(path.join(home, folder));
for (const file of ['todo.md', 'todo', 'from-the-other-one.arra-notes']) fs.writeFileSync(path.join(home, file), 'x\n');
const commands = ['search', 'learn', 'list', 'status', 'doctor'];
const heard = (line: string) => hear(line, { cwd: home, home, commands });

const at = (name: string) => path.join(home, name);
const ask = (text: string, near?: string): Heard => ({ do: 'ask', text, ...(near && { near }) });
const tell = (text: string): Heard => ({ do: 'tell', text });
/** One test for a group: every line, and what it is. */
const table = (name: string, lines: Array<[line: string, is: Heard]>) => test(name, () => {
  expect(lines.map(([line]) => [line, heard(line)])).toEqual(lines);
});

describe('a place', () => {
  table('a folder is read, however it is written', [
    ['~/notes', { do: 'read', at: at('notes') }], ['notes', { do: 'read', at: at('notes') }], ['./notes', { do: 'read', at: at('notes') }],
    ['.', { do: 'read', at: home }], ['~', { do: 'read', at: home }], [at('notes'), { do: 'read', at: at('notes') }],
    ['My Notes', { do: 'read', at: at('My Notes') }], ['~/My\\ Notes', { do: 'read', at: at('My Notes') }],
    ['"~/My Notes"', { do: 'read', at: at('My Notes') }],
    ['read notes', { do: 'read', at: at('notes') }], ['add ~/notes', { do: 'read', at: at('notes') }],
    ['อ่าน ~/notes', { do: 'read', at: at('notes') }],
  ]);
  table('one that is not there is said to be missing, and is no question', [
    ['~/nots', { do: 'missing', at: at('nots') }], ['/no/such/place', { do: 'missing', at: '/no/such/place' }],
    ['pack nots', { do: 'missing', at: at('nots') }],
    ['other.arra-notes', { do: 'missing', at: at('other.arra-notes') }],
  ]);
  table('a picture that is dropped here from another machine is a file that is not there, and no question', [
    ['/var/folders/41/T/Screenshot\\ 2569-12-25\\ at\\ 09.45.19.png', { do: 'missing', at: '/var/folders/41/T/Screenshot 2569-12-25 at 09.45.19.png' }],
    ["'/var/folders/41/T/Screen shot.png'", { do: 'missing', at: '/var/folders/41/T/Screen shot.png' }],
    ['/ or a comma, which one', ask('/ or a comma, which one')],
  ]);
  table('a single file is one file, one to pack is told so by `pack` itself, and a packed one is taken', [
    ['todo.md', { do: 'one file', at: at('todo.md') }], ['read todo.md', { do: 'one file', at: at('todo.md') }], ['pack todo.md', { do: 'pack', at: at('todo.md') }],
    ['from-the-other-one.arra-notes', { do: 'take', at: at('from-the-other-one.arra-notes') }],
  ]);
  table('a word that is a folder only by chance is a question', [['music', ask('music')], ['todo', ask('todo')], ['read the letter', ask('read the letter')]]);
});

describe('a question', () => {
  table('needs no quotes, and what people say before it is dropped', [
    ['where is the spare key', ask('where is the spare key')], ['"where is the spare key"', ask('where is the spare key')],
    ['ask where is the key', ask('where is the key')], ['please tell me where the key is', ask('where the key is')],
    ['tell me: who has the ladder', ask('who has the ladder')],
    ['บอกหน่อยว่ากุญแจอยู่ไหน', ask('กุญแจอยู่ไหน')],
  ]);
  table('begins with a word of ours and is one all the same', [
    ['again and again', ask('again and again')], ['pack for the trip', ask('pack for the trip')], ['friend of Ann', ask('friend of Ann')],
    ['help me find the key', ask('help me find the key')], ['note about the roof', ask('note about the roof')],
    ['จำได้ไหมว่ากุญแจอยู่ไหน', ask('จำได้ไหมว่ากุญแจอยู่ไหน')], ['จดไว้ที่ไหน', ask('จดไว้ที่ไหน')], ['ลืมกุญแจไว้ที่ไหน', ask('ลืมกุญแจไว้ที่ไหน')],
    ['จำนวนแขก', ask('จำนวนแขก')], ['จดหมายจากธนาคาร', ask('จดหมายจากธนาคาร')], ['บันทึกการประชุม', ask('บันทึกการประชุม')],
  ]);
  table('a slip of the finger is a question that says which word is near', [
    ['agian', ask('agian', 'again')], ['frend', ask('frend', 'friend')], ['serch', ask('serch', 'search')], ['lsit', ask('lsit', 'list')],
    ['forget the milk', ask('forget the milk', 'forget that')], ["remeber the key is at Ann's", ask("remeber the key is at Ann's", 'remember "..."')],
    ['remember when we met?', ask('remember when we met?', 'remember "..."')], ['wine', ask('wine')], ['constructor', ask('constructor')],
  ]);
});

describe('remember', () => {
  table('keeps what comes after it', [
    ["remember the ladder is at Ton's house", tell("the ladder is at Ton's house")], ['remember that the key is here', tell('the key is here')],
    ['remember: milk', tell('milk')], ['Remember "The key is here."', tell('The key is here.')], ['please remember the key', tell('the key')],
    ["don't forget the dentist on Friday", tell('the dentist on Friday')], ['note that the gate is 4471', tell('the gate is 4471')],
    ['note: gate 4471', tell('gate 4471')],
    ['remember the list:\n- milk\n- eggs', tell('the list:\n- milk\n- eggs')],
  ]);
  table('so do จำไว้ว่า and จดไว้, with what makes them softer', [
    ['จำไว้ว่า ช่างประปาชื่อลุงชัย', tell('ช่างประปาชื่อลุงชัย')], ['จำไว้ว่าช่างประปาชื่อลุงชัย', tell('ช่างประปาชื่อลุงชัย')],
    ['จำไว้แม่กินกุ้งไม่ได้', tell('แม่กินกุ้งไม่ได้')],
    ['จำว่ากุญแจอยู่กับป้า', tell('กุญแจอยู่กับป้า')], ['ช่วยจำหน่อยว่ารถอยู่ชั้นสาม', tell('รถอยู่ชั้นสาม')],
    ['ช่วยจำไว้ด้วยนะว่ารถอยู่ชั้นสาม', tell('รถอยู่ชั้นสาม')],
    ['จดไว้ ซื้อนม', tell('ซื้อนม')], ['จดไว้ซื้อนม', tell('ซื้อนม')], ['จดไว้ที่ตู้เย็นว่าซื้อนม', tell('ที่ตู้เย็นว่าซื้อนม')],
    ['บันทึกไว้ว่าวันนี้ฝนตก', tell('วันนี้ฝนตก')],
  ]);
  table('alone it keeps nothing', [['remember', tell('')], ['remember that', tell('')], ['จำไว้', tell('')], ['จำไว้ว่า', tell('')]]);
});

describe('the other words', () => {
  table('forget', [
    ['forget that', { do: 'forget that' }], ['Forget that.', { do: 'forget that' }], ['forget it', { do: 'forget that' }],
    ['ลืมอันนั้น', { do: 'forget that' }],
    ['ลืมเรื่องนี้ไปเลย', { do: 'forget that' }], ['forget ~/notes', { do: 'forget', at: at('notes') }],
    ['forget notes', { do: 'forget', at: at('notes') }],
    ['ลืม ~/notes', { do: 'forget', at: at('notes') }], ['forget ~/gone-from-the-disk', { do: 'forget', at: at('gone-from-the-disk') }],
  ]);
  table('again, and the one before', [
    ['again', { do: 'again' }], ['เริ่มใหม่', { do: 'again' }], ['อ่านใหม่ทั้งหมด', { do: 'again' }], ['again --back', { do: 'again', back: true }],
    ['again --tidy', { do: 'again', tidy: true }], ['again tidy', { do: 'again', tidy: true }],
    ['again back', { do: 'again', back: true }],
  ]);
  table('pack, friend, help, and nothing at all', [
    ['pack ~/notes', { do: 'pack', at: at('notes') }], ['pack notes', { do: 'pack', at: at('notes') }],
    ['แพ็ค ~/notes', { do: 'pack', at: at('notes') }], ['pack', { do: 'pack', at: '' }],
    ['friend', { do: 'friend' }], ['friend me --all', { do: 'friend', words: 'me --all' }],
    ['help', { do: 'help' }], ['--help', { do: 'help' }], ['help again', { do: 'help' }], ['remember --help', { do: 'help' }],
    ['ช่วยด้วย', { do: 'help' }], ['วิธีใช้', { do: 'help' }],
    ['', { do: 'state' }], ['  ', { do: 'state' }],
  ]);
});

describe('what is told stays as it was said', () => {
  table('it may end like an option, and begin and end with quotes that are its own', [
    ['remember du is called with -h', tell('du is called with -h')], ['remember lpr --help', tell('lpr --help')], ['remember -h', { do: 'help' }],
    ['remember "Yes" is left, right is "No"', tell('"Yes" is left, right is "No"')], ['remember "the gate is blue"', tell('the gate is blue')],
    ["'Muai' lives next to 'Ton'", ask("'Muai' lives next to 'Ton'")], ['pack ~/notes --help', { do: 'help' }],
  ]);
});

describe('small talk', () => {
  const chat: Heard = { do: 'small talk' };
  table('is not searched for', [['oh', chat], ['Hi!', chat], ['ok', chat], ['thank you', chat], ['สวัสดีครับ', chat], ['ขอบคุณค่ะ', chat], ['ไง', chat]]);
  table('with more behind it it is a question like any other', [
    ['oh where is the key', ask('oh where is the key')], ['ok google', ask('ok google')], ['ขอบคุณใครดี', ask('ขอบคุณใครดี')], ['car', ask('car')],
  ]);
});
