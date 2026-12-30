// Text on a card shows words, not Markdown: every mark goes, no word is lost, and a sign that is no mark stays.
import { describe, expect, test } from 'bun:test';
import { plainWords } from '../plainWords';

const reads = (cases: [string, string][]) => { for (const [markdown, words] of cases) expect(plainWords(markdown)).toBe(words); };

describe('marks go, words stay', () => {
  test('bold, emphasis, struck text and code ticks', () => reads([
    ['**Garden**: a slow walk', 'Garden: a slow walk'],
    ['a *quiet* and _warm_ ***cup***, ~~cold~~', 'a quiet and warm cup, cold'],
    ['run `tea set warm` once', 'run tea set warm once'],
    ['edit **/etc/lamps** now', 'edit /etc/lamps now'],
    ['**ข้อ 1**: เปิดไฟก่อนค่ำ', 'ข้อ 1: เปิดไฟก่อนค่ำ'],
  ]));

  test('headings, quotes, rules and lists, also in lines that were joined by spaces', () => reads([
    ['### The pond ## Rules open slowly', 'The pond Rules open slowly'],
    ['> one frog > two frogs, >3 of them', 'one frog two frogs, >3 of them'],
    ['Said today: > "slow water"', 'Said today: "slow water"'],
    ['first --- then', 'first then'],
    ['- the path - the moss', 'the path · the moss'],
    ['Seen: - **Lotus**: white - [x] counted', 'Seen: Lotus: white · ✓ counted'],
    ['- [ ] push the boat - [x] feed the fish', 'push the boat · ✓ feed the fish'],
    ['1. Water 2. Leaves', '1. Water 2. Leaves'],
    ['**Day**: Monday **Place:** the pond, by **the gate**', 'Day: Monday · Place: the pond, by the gate'],
  ]));

  test('links, pictures, page links, tags, comments and entities', () => reads([
    ['see [the plan](https://example.com/a) and ![a pond](pond.png)', 'see the plan and a pond'],
    ['[![a pond](https://example.com/p.svg)](https://example.com/pond_(water) "The pond"), [cut](https://exam…', 'a pond, cut'],
    ['see [[tea-rules|the rules]] in [[tea]]', 'see the rules in tea'],
    ['<details><summary>More</summary> tea<br/>cups <!-- not for readers --></details>', 'More tea cups'],
    ['salt &amp; pepper&nbsp;&lt;3', 'salt & pepper <3'],
    ['<p align="center"><b>warm</b></p>', 'warm'],
    ['``` bash tea ``` ```ts cup # two ```', 'bash tea cup # two'],
    ['run ```tea set warm``` now', 'run tea set warm now'],
  ]));
});

describe('a table reads as its cells', () => {
  test('the column names and the dashed row go when rows follow', () => reads([
    ['| Pond | Level | |---|:---:| | North | low | | South | - |', 'North · low · South · -'],
    ['Today | Pond | Level | |---|---| | North | low |', 'Today · North · low'],
    ['|---|---|---| | บ่อเหนือ | `low-tide` ปรับแล้ว |', 'บ่อเหนือ · low-tide ปรับแล้ว'],
  ]));

  test('without rows the names are all there is; a dashed row that was cut goes too', () => reads([
    ['| Pond | Level |', 'Pond · Level'],
    ['| Pond | Level | |---|--…', 'Pond · Level'],
    ['|---|---|', ''],
  ]));

  test('words in front of a table stay, bars and all', () => reads([
    ['Say string | null here. Results: | Pond | Level | |---|---| | North | low |', 'Say string | null here. Results: North · low'],
    ['| Pond | Level |---|---| | North | low |', 'Pond · Level · North · low'],
  ]));

  test('a bar between two facts divides them', () => reads([['**Date**: Monday | **Next**: Sunday | Tea: green', 'Date: Monday · Next: Sunday · Tea: green']]));
});

describe('a sign that is no mark stays', () => {
  const same = (texts: string[]) => reads(texts.map((text) => [text, text]));

  test('stars, dashes and signs of a number', () => {
    same(['3 > 2 and 2 ** 8', '2**10 bytes, x**2 + y**2', 'def f(**kwargs)', 'a === b', 'issue #99, C#', 'north - south, not east', '--force', 'half ~ whole', 'size = 2 * 4', 'ราคา 100 บาท*', ':wq saves the file']);
    reads([
      ['- 5 + 3 = 8 baht - open 9:00 - 17:00 - closed on Sunday', '5 + 3 = 8 baht · open 9:00 - 17:00 · closed on Sunday'],
      ['> a load > 5 is too much > run echo hi >> log.txt', 'a load > 5 is too much run echo hi >> log.txt'],
      ['>3 frogs', '>3 frogs'],
    ]);
  });

  test('names, paths and addresses', () => same([
    'snake_case_name and __init__', '~/.lamp/<room>/warm.json', 'src/**/*.ts and **/agents/**', '(*.ts|*.js)', 'a|b', 'ps aux | grep tea', 'mail <a@b.co> or <https://example.com/a_b>',
    'wrap it in a <div> not a <span>', 'copy <source> to <dest>', 'call on[name](event) now', 'if [[ -f tea ]]',
  ]));
});

test('code keeps its own signs', () => reads([
  ['`src/**/*.ts` and `a | b` in `**kw`', 'src/**/*.ts and a | b in **kw'],
  ['| `ls | wc` | counts | |---|---| | `x_y_z` | - |', 'x_y_z · -'],
]));

test('text cut in the middle of a mark shows no half of it', () => reads([
  ['the **north ga…', 'the north ga…'], ['ที่**บ่อเหนือ… then **south**', 'ที่บ่อเหนือ… then south'], ['the north **…', 'the north …'], ['the north gate*…', 'the north gate…'], ['- **Gate**: open - **South*…', 'Gate: open · South…'], ['run `tea se…', 'run tea se…'],
  ['see [the plan](https://exam…', 'see the plan'], ['a <!-- not for…', 'a'],
]));

test('nothing in, nothing out', () => { for (const empty of ['', '   ', '**', '---', '> ']) expect(plainWords(empty)).toBe(''); });
