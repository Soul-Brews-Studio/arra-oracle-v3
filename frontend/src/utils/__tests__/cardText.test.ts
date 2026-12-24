// The words of a note's card, from what the server sends: the first line as `title`, the next lines joined by spaces as `preview`.
import { describe, expect, test } from 'bun:test';
import { cardText, nameInWords, placeOf } from '../cardText';

const file = 'github.com/made-up/pond-oracle/ψ/memory/learnings/2026-12-21_fish-pond-levels.md';
const card = (title: string, preview = '', source_file = file) => cardText({ title, preview, source_file });

describe('a note without a title of its own: the server puts the file name in front', () => {
  test('the name in words is the title, the first heading opens the excerpt', () => {
    expect(card('2026-12-21_fish-pond-levels - ระดับน้ำ (ย่อ): | บ่อ | ระดับ |', '|---|---| | **เหนือ** | `low` |'))
      .toEqual({ title: 'Fish pond levels', excerpt: 'ระดับน้ำ (ย่อ): เหนือ · low' });
    expect(card('2026-12-21_fish-pond-levels - Summary: - **Gate**: open', '- **Next**: Sunday'))
      .toEqual({ title: 'Fish pond levels', excerpt: 'Summary: Gate: open · Next: Sunday' });
  });

  test('the same with the whole path in front, and with a line that was cut', () => {
    const path = file.replace(/\.md$/, '');
    expect(card(`${path} - # A. The gate — open…`, '|---|---| | North | low |')).toEqual({ title: 'Fish pond levels', excerpt: 'A. The gate — open… North · low' });
    expect(card(`${path} - # Open…`)).toEqual({ title: 'Fish pond levels', excerpt: 'Open…' });
  });

  test('a file name of one word names nothing: the heading stays the title', () => {
    expect(card('soul - What the pond is: > slow water', '', 'ψ/memory/resonance/soul.md')).toEqual({ title: 'What the pond is', excerpt: 'slow water' });
  });
});

describe('a note with a title of its own keeps it', () => {
  test('a short line is the title, colon and all', () => {
    expect(card('W-LIGHT: the evening walk (24 Dec)')).toEqual({ title: 'W-LIGHT: the evening walk (24 Dec)', excerpt: '' });
    expect(card('ช่วงเวลาเงียบ', 'ปิดเพลงหลังค่ำ --- *Added via Oracle Learn*')).toEqual({ title: 'ช่วงเวลาเงียบ', excerpt: 'ปิดเพลงหลังค่ำ' });
  });

  test('raw Markdown behind the colon is the text, not the title', () => {
    expect(card('The tea rules (2026-12-01): 1. **Water Is First** — boil it', '2. **Leaves** — look')).toEqual({ title: 'The tea rules (2026-12-01)', excerpt: '1. Water Is First — boil it 2. Leaves — look' });
    expect(card('**Kettle**: Tin (the first)').title).toBe('Kettle: Tin (the first)');
  });

  test('a long line ends at its colon; a heading that names nothing gives way to the file name', () => {
    const text = 'the gate stays shut until the water is still, whatever the hour or the weather may be';
    expect(card(`How the north gate works: ${text}`)).toEqual({ title: 'How the north gate works', excerpt: text });
    expect(card(`Notes: ${text}`)).toEqual({ title: 'Fish pond levels', excerpt: `Notes: ${text}` });
  });

  test('a first sentence that was cut for a title is not said twice', () => {
    const whole = 'v2 rain gauge: the bucket is read at 06:30, not at the hour bell';
    const cut = whole.slice(0, whole.indexOf('ur bell')); // "... not at the ho"
    expect(card(cut, `${whole}, since Monday --- *Added via Oracle Learn*`)).toEqual({ title: `${whole}, since Monday`, excerpt: '' });
    expect(card(cut, `${whole}, since Monday. The old one stood in the shade and read too low.`))
      .toEqual({ title: `${cut}ur`, excerpt: 'bell, since Monday. The old one stood in the shade and read too low.' });
  });
});

describe('a note that opens with its YAML head', () => {
  test('the heading after the head is the title', () => {
    expect(card('---: name: Pond', 'born: 2026-12-01 theme: still --- # The Pond — still water ## Rules - open `slowly`', 'ψ/memory/resonance/pond.md'))
      .toEqual({ title: 'The Pond — still water', excerpt: 'Rules - open slowly' });
  });

  test('a head longer than the preview leaves the file name', () => {
    expect(card('---: date: 2026-12-21', 'tags: a, b')).toEqual({ title: 'Fish pond levels', excerpt: '' });
  });
});

test('a card always has a title', () => {
  for (const title of ['', '---', '**', '|---|']) expect(card(title, '', 'ψ/inbox/soul.md').title).toBe('soul');
  expect(cardText({ source_file: 'ψ/inbox/soul.md' })).toEqual({ title: 'soul', excerpt: '' });
});

test('a file name in words, without its day and hour', () => {
  const words: [string, string][] = [['2026-12-21_fish-pond', 'Fish pond'], ['14.05_disk-full-rule', 'Disk full rule'], ['2026-12-21_14.05_disk-full', 'Disk full'], ['pond_2026-12-21_soul', 'Pond soul'], ['2026-12-21_บ่อน้ำ-เหนือ', 'บ่อน้ำ เหนือ'], ['soul', ''], ['2026-12-21_soul', '']];
  for (const [name, said] of words) expect(nameInWords(`ψ/memory/${name}.md`)).toBe(said);
});

test('where a note lives: the repository, else the folder', () => {
  expect(placeOf(file)).toBe('pond-oracle');
  expect(placeOf('ψ/memory/learnings/a.md')).toBe('ψ/memory/learnings');
  expect(placeOf('a.md')).toBe('');
});
