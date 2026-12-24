/**
 * Markdown out, words stay: for text shown where Markdown is not drawn, such as a card's title and excerpt. The text may be
 * several lines joined by spaces, so a mark that opens a line is also looked for after a space, and only where it cannot be
 * an ordinary sign: `a > b`, `2 ** 8`, `#99` and a dash between two words stay as they are.
 */

const TAG = /<\/?(?:a|b|br|center|code|dd|del|details|div|dl|dt|em|h[1-6]|hr|i|img|kbd|li|ol|p|picture|pre|s|small|source|span|strong|sub|summary|sup|table|tbody|td|th|thead|tr|u|ul)(?:\s[^<>]*)?\/?>/gi;
/** A table's `|---|:--|` row, also when a cut left only its start. A cell that holds one dash is not a rule. */
const TABLE_RULE = /\|(?:\s*(?:-{2,}:?|:-+:?)\s*\|)+(?:\s*:?-*:?…?$)?|\|\s*(?:-{2,}:?|:-+:?)\s*…?$/;
const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

/** A table reads as its cells, `a · b · c`; the column names go when rows follow them. A `|` between words divides as well. */
function tableWords(text: string): string {
  const rule = TABLE_RULE.exec(text);
  if (!rule && !/^\s*\|/.test(text)) return text.replace(/\s\|(?=\s)/g, ' ·');
  let cells = text;
  if (rule) {
    const names = text.slice(0, rule.index);
    const rows = text.slice(rule.index + rule[0].length);
    const before = names.includes('|') ? names.slice(0, names.indexOf('|')) : names;
    cells = `${/[^\s|:…-]/.test(rows) ? before : names}|${rows}`;
  }
  return cells.replace(new RegExp(TABLE_RULE, 'g'), '|').replace(/\s*(?:\|\s*)+/g, ' · ');
}

/** A list reads as its items, `a · b`, and so do lines that open with a bold label (`**Day**: ...`). In running text only a dash before bold, code or a tick box opens an item. */
function listWords(text: string): string {
  const list = /^\s*[-*+]\s+/.exec(text);
  const items = list
    ? text.slice(list[0].length).replace(/\s[-*+]\s+(?=\S)/g, ' · ')
    : text.replace(/\s[-*+]\s+(?=\*\*|\[[ xX]\]\s|\uFDD0)/g, ' · ');
  return items.replace(/(^|·\s)\[[ xX]\]\s+/g, '$1').replace(/([^\s·:(–—-])\s+(?=\*\*[^*]{1,40}(?:\*\*:|:\*\*))/g, '$1 · ');
}

/** Quoted lines lose their `>`: every one of them in a text that opens with a quote, else only before a quote sign or bold. */
const quoteWords = (text: string): string =>
  (/^\s*>/.test(text) ? text.replace(/^\s*>+/, '').replace(/\s>+(?=\s|$)/g, ' ') : text.replace(/\s>\s+(?=["“*_])/g, ' '));

export function plainWords(markdown: string): string {
  // Code keeps its own signs (`src/**`, `a | b`): it steps aside while the rules run and comes back without its ticks.
  // U+FDD0 and U+FDD1 are never characters of a text.
  const code: string[] = [];
  const words = markdown
    .replace(/`{3,}[\w+-]*/g, ' ')
    .replace(/`([^`]+)`/g, (_, inner: string) => `\uFDD0${code.push(inner) - 1}\uFDD1`)
    .replace(/<!--.*?(?:-->|$)/g, ' ')
    .replace(TAG, ' ')
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, label?: string) => label ?? target)
    .replace(/!?\[([^\]]*)\]\([^)]*(?:\)|$)/g, '$1');
  return listWords(quoteWords(tableWords(words)))
    .replace(/(^|\s)(?:-{3,}|\*{3,}|_{3,})(?=\s|$)/g, '$1')
    .replace(/\*{2,}(?=\S)/g, '').replace(/(\S)\*{2,}/g, '$1').replace(/\*+(?=…?$)/, '')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/(^|[\s("“])([*_])(?=\S)([^*_]*[^\s*_])\2(?=$|[\s.,;:!?)"”…])/g, '$1$3')
    .replace(/(^|\s)#{1,6}\s+/g, '$1')
    .replace(/`/g, '')
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity])
    .replace(/\uFDD0(\d+)\uFDD1/g, (_, at: string) => code[Number(at)])
    .replace(/\s+/g, ' ')
    .replace(/(?: ·)+(?= ·)/g, '')
    .replace(/^[\s·:;,|]+|[\s·|]+$/g, '');
}
