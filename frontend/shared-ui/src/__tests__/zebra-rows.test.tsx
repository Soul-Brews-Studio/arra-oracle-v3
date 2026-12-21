/**
 * Every table and row list of card #3188 stripes its rows with the shared strings (zebra-classes.test.ts), and no
 * header row. The two lists that take their data as props are rendered; the pages that fetch when they mount are read
 * in source. One rule for all of them: the row element itself carries the class, by name from the shared package.
 */
import { expect, test } from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ZEBRA_ROW, ZEBRA_ROW_HOVER } from '../ui-classes';
import type { Tier, TierDoc } from '../../../src/api/tiers';
import { McpGroups } from '../../../src/pages/mcp/McpGroups';
import type { McpTool } from '../../../src/pages/mcp/toolView';
import { TierDocCard } from '../../../src/pages/memory-tiers/TierDocCard';
import type { ToolConfig } from '../../../src/pages/tools-config/toolsConfigModel';

const STUDIO = join(import.meta.dir, '..', '..', '..', 'src');
const page = (path: string) => readFileSync(join(STUDIO, path), 'utf-8');

/** The className of the first JSX tag after `anchor` in a page's source: a quoted string, a template literal or a name in braces. */
function classAfter(source: string, anchor: string): string {
  const at = source.indexOf(anchor);
  if (at < 0) throw new Error(`"${anchor}" is gone from this page: move the zebra check to the new row element`);
  let from = source.indexOf('className=', at) + 'className='.length;
  if (source[from] === '{') from += 1;                 // className={...}: what follows is the value
  const quoted = source[from] === '"' || source[from] === '`';
  if (quoted) from += 1;                               // className="..." or className={`...`}: step past the quote
  const to = quoted ? source.indexOf(source[from - 1], from) : source.indexOf('}', from);
  return source.slice(from, to < 0 ? undefined : to);
}

/** The row's class names the shared string, and the page imports that name from the shared package (a look-alike local would pass the first check alone). */
function striped(source: string, anchor: string, ...names: string[]): string {
  for (const name of names) {
    expect(classAfter(source, anchor)).toContain('${' + name + '}');
    expect(source).toMatch(new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '@ui-oracle/shared-ui'`));
  }
  return classAfter(source, anchor);
}

test('MCP tools: every row is striped and hovers above the stripe; each list starts with a row, so the count starts at one', () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'loose'];
  const config: ToolConfig = {
    groups: [
      { group: 'search', tools: ['a', 'b', 'c'].map((name) => ({ name, enabled: true })) },
      { group: 'knowledge', tools: ['d', 'e'].map((name) => ({ name, enabled: true })) },
    ],
    enabled_tools: names, disabled_tools: [], always_on_tools: [], config_path: '', config_exists: true, env_override: false,
  };
  const tools: McpTool[] = names.map((name) => ({ name, description: `${name} tool` }));
  const markup = render(createElement(McpGroups, { tools, config, busy: false, onSubmit: () => {} }), '/tools/mcp');

  const rows = [...markup.matchAll(/<div role="listitem" class="([^"]*)"/g)].map((m) => m[1]);
  expect(rows.length).toBe(names.length);
  for (const row of rows) {
    expect(row).toContain(ZEBRA_ROW);
    expect(row).toContain(ZEBRA_ROW_HOVER);
  }
  // the group heading sits outside its list: a heading inside it would take the first count and stripe the wrong rows
  for (const heading of markup.matchAll(/<h2[^>]*>/g)) expect(heading[0]).not.toContain('even:');
  for (const list of markup.matchAll(/<div role="list"[^>]*>(<[^>]+>)/g)) expect(list[1]).toContain('role="listitem"');
});

test('memory note cards: the card is the row, on every view', () => {
  const tier: Tier = { key: 'learning', label: 'Learning', color: '#60a5fa', order: 0, enabled: true, search: 'boost', fade: 'slow', from: [] };
  const doc = (n: number): TierDoc => ({ id: `d${n}`, source_file: `note-${n}.md`, title: `Note ${n}`, preview: '', chunks: 1, created_at: null, tier: 'learning' });
  const noop = () => {};
  for (const view of ['learning', 'archive', 'superseded']) {
    const list = createElement('ul', null, [1, 2, 3].map((n) =>
      createElement(TierDocCard, { key: n, doc: doc(n), tiers: [tier], view, busy: false, canMove: false, onMove: noop, onEdit: noop, onDelete: noop, onRestore: noop })));
    const rows = [...render(list).matchAll(/<li class="([^"]*)"/g)].map((m) => m[1]);
    expect(rows.length).toBe(3);
    for (const row of rows) expect(row).toContain(ZEBRA_ROW);
  }
});

test('the MCP source keeps its hover on the row', () => {
  const source = page('pages/mcp/McpGroups.tsx');
  striped(source, 'role="listitem"', 'ZEBRA_ROW', 'ZEBRA_ROW_HOVER');
});

test('Plugins: the plugin row is striped', () => {
  striped(page('pages/Plugins.tsx'), '<li className=', 'ZEBRA_ROW');
});

test('search results hand their card the tone', () => {
  // LogCard paints itself and is not this page's to change; it reads the legacy --bg-card bridge, so the row sets that
  const source = page('pages/Search.tsx');
  expect(classAfter(source, '<div key={doc.id} className=').trim()).toBe('ZEBRA_CARD_ROW');
  expect(source).toMatch(/import \{[^}]*\bZEBRA_CARD_ROW\b[^}]*\} from '@ui-oracle\/shared-ui'/);
  const card = /\.card\s*\{([^}]*)\}/.exec(page('components/LogCard.module.css'))?.[1] ?? '';
  expect(card).toContain('background: var(--bg-card)');
});

test('Traces: a trace and its children are the row, and the parent card lets the tone through', () => {
  // the page was split into pages/traces/ (#3369): the row is the list view's group, the parent card is TraceRow
  expect(striped(page('pages/traces/TracesListView.tsx'), '<div key={root.traceId}', 'ZEBRA_ROW')).toContain('group ');
  expect(classAfter(page('pages/traces/TraceRow.tsx'), 'data-trace-row={row.traceId}')).toContain('group-even:bg-transparent');
});

test('the vector documents table stripes body rows only; the header row never', () => {
  const source = page('pages/vector/VectorDocuments.tsx');
  striped(source, '<tr key={doc.id}', 'ZEBRA_ROW', 'ZEBRA_ROW_HOVER');
  const head = source.slice(source.indexOf('<thead'), source.indexOf('</thead>'));
  expect(head).not.toContain('ZEBRA_ROW');
  expect(head).not.toContain('even:');
});

function render(node: ReactNode, at = '/'): string {
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [at] }, node));
}
