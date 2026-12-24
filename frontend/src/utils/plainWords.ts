/**
 * Markdown out, words stay: for text shown where Markdown is not drawn, such as a card's title and excerpt. The text may be
 * several lines joined by spaces, so a mark that opens a line is also looked for after a space, and only where it cannot be an
 * ordinary sign: `a > 5`, `2**10`, `src/**`, `a | b`, `9:00 - 17:00`, `#99` and `<name>` stay as they are.
 * No lookbehind in here: Safari before 16.4 cannot read a file that has one.
 */

const TAG = /<(\/?)(a|b|br|center|code|dd|del|details|div|dl|dt|em|h[1-6]|hr|i|img|kbd|li|ol|p|picture|pre|s|small|source|span|strong|sub|summary|sup|table|tbody|td|th|thead|tr|u|ul)(\s[^<>]*=[^<>]*)?\s*(\/?)>/gi;
/** `[words](target)`, also with the target cut off: a target holds no space, but may hold one pair of brackets and a "title". `on[x](event)` is no link. */
const LINK = /(^|[^\w\])])!?\[([^\]]*)\]\([^\s()]*(?:\([^\s()]*\)[^\s()]*)*(?:\s+"[^"]*(?:"|$))?(?:\)|$)/g;
/** A table's `|---|:--|` row, also when a cut left only its start. A cell that holds one dash is not a rule. */
const TABLE_RULE = /\|(?:\s*(?:-{2,}:?|:-+:?)\s*\|)+(?:\s*:?-*:?…?$)?|\|\s*(?:-{2,}:?|:-+:?)\s*…?$/;
const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

/** `<br>`, a tag with attributes and a tag that is closed again go. A lone `<source>` or `<div>` is a word of the text. */
function withoutTags(text: string): string {
  const names = (slash: string) => new Set([...text.matchAll(TAG)].filter((tag) => tag[1] === slash).map((tag) => tag[2].toLowerCase()));
  const [opened, closed] = [names(''), names('/')];
  return text.replace(TAG, (tag, _slash, name: string, attributes?: string, self?: string) => {
    const key = name.toLowerCase();
    return attributes || self || ['br', 'hr', 'details'].includes(key) || (opened.has(key) && closed.has(key)) ? ' ' : tag;
  });
}

/** A table reads as its cells, `a · b · c`; its column names go when rows follow them. Outside a table a `|` before a label divides two facts. */
function tableWords(text: string): string {
  const cells = (part: string) => part.replace(new RegExp(TABLE_RULE, 'g'), '|').replace(/\s*(?:\|\s*)+/g, ' · ');
  const rule = TABLE_RULE.exec(text);
  if (!rule) return /^\s*\|/.test(text) ? cells(text) : text.replace(/\s\|(?=\s+(?:\*\*|[^\s|:]+:\s))/g, ' ·');
  const rows = text.slice(rule.index + rule[0].length);
  const names = text.slice(0, rule.index).split('|');
  const columns = rule[0].match(/-+/g)?.length ?? 0;
  const drop = names.length > columns + 1 && /[^\s|:…-]/.test(rows);
  return drop ? `${names.slice(0, -(columns + 1)).join('|')} · ${cells(rows)}` : cells(text);
}

/**
 * A list reads as its items, `a · b`, and so do lines that open with a bold label (`**Day**: ...`). The list's own mark divides
 * it, but not between two numbers. In running text only a dash before bold, code or a tick box opens an item.
 */
function listWords(text: string): string {
  const list = /^\s*([-*+])\s+/.exec(text);
  const items = list
    ? text.slice(list[0].length).replace(/(\S)\s([-*+])\s+(?=(\S))/g, (all, before: string, mark: string, after: string) =>
      (mark !== list[1] || /\d\d/.test(before + after) ? all : `${before} · `))
    : text.replace(/\s-\s+(?=\*\*|\[[ xX]\]\s|\uFDD0)/g, ' · ');
  return items.replace(/(^|·\s)\[([ xX])\]\s+/g, (_, start: string, box: string) => (box === ' ' ? start : `${start}✓ `))
    .replace(/([^\s·:(–—-])\s+(?=\*\*[^*]{1,40}(?:\*\*:|:\*\*))/g, '$1 · ');
}

/** Quoted lines lose their `>`: in a text that opens with a quote every one that no number follows, else only before a quote sign or bold. */
const quoteWords = (text: string): string =>
  (/^\s*>(?!\d)/.test(text) ? text.replace(/^[\s>]+/, '').replace(/\s>(?=\s+\D)/g, '') : text.replace(/\s>\s+(?=["“*_])/g, ' '));

export function plainWords(markdown: string): string {
  // Code keeps its own signs (`src/**`, `a | b`): it steps aside while the rules run and comes back without its ticks.
  // U+FDD0 and U+FDD1 are never characters of a text.
  const code: string[] = [];
  const hold = (_: string, inner: string) => `\uFDD0${code.push(inner.trim()) - 1}\uFDD1`;
  const words = markdown
    // a fence on lines of its own has a space before its end, and its first word is the language; else that word is code too
    .replace(/`{3,}([\w+-]*)(?:\s+|$)(.*?)(`{3,}|$)/g, (_, first: string, inner: string, end: string) => hold('', end && /\S$/.test(inner) ? `${first} ${inner}` : inner))
    .replace(/`([^`]+)`/g, hold)
    .replace(/<!--.*?(?:-->|$)/g, ' ')
    .replace(/!?\[\[(?!\s)([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, label?: string) => label ?? target)
    .replace(LINK, '$1$2').replace(LINK, '$1$2'); // twice: a picture inside a link
  return listWords(quoteWords(tableWords(withoutTags(words))))
    .replace(/(^|\s)(?:-{3,}|\*{3,}|_{3,})(?=\s|$)/g, '$1')
    // bold: a pair, then a half whose other half was cut off. Not inside a word (`2**10`) nor beside a slash (`src/**`).
    .replace(/(^|[^\w/*])\*{2,}(?![\s*])((?:[^*]|\*(?!\*))*?[^\s*])\*{2,}/g, (all, before: string, bold: string) => (/^\/(?:\*|.*\/$)/.test(bold) ? all : before + bold))
    .replace(/\*+(?=…)|(?:^|\s)\*{2,}$/g, '')
    .replace(/(^|[^\w/*])\*{2,}(?=[^\s*/][^*]*…)/g, '$1').replace(/([^\s*/])\*{2,}(?=$|[^\w/*(])/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/(^|[\s("“])([*_])(?=[^\s.])([^*_]*[^\s*_])\2(?=$|[\s.,;:!?)"”…])/g, '$1$3')
    .replace(/(^|\s)#{1,6}\s+/g, '$1')
    .replace(/`/g, '')
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity])
    .replace(/\uFDD0(\d+)\uFDD1/g, (_, at: string) => code[Number(at)])
    .replace(/\s+/g, ' ')
    .replace(/(?: ·)+(?= ·)/g, '').replace(/: · /g, ': ')
    .replace(/^(?:[\s·|]+|[:;,]\s+)+|[\s·|]+$/g, '');
}
