// Which arrows the focused element keeps for itself. 2026-12-21: the Search box has the focus when the page opens, and the old
// rule ("any input") swallowed every ↑ ↑ ↓ ↓ there, so the shortcut seemed broken and could not flip back.
import { expect, test } from 'bun:test';
import { arrowsBusy } from '../sequence';

const el = (tagName: string, opts: { type?: string; role?: string; list?: boolean; editable?: boolean } = {}) => ({
  tagName, isContentEditable: !!opts.editable,
  getAttribute: (n: string) => (n === 'type' ? opts.type ?? null : null),
  hasAttribute: (n: string) => n === 'list' && !!opts.list,
  closest: (sel: string) => (opts.role && sel.includes(`[role=${opts.role}]`) ? {} : null),
}) as unknown as EventTarget;

test('a one-line text box (the Search box): ↑ ↓ are free, ← → are its caret', () => {
  expect(arrowsBusy(el('INPUT', { type: 'text' }), 'vertical')).toBe(false);
  expect(arrowsBusy(el('INPUT'), 'vertical')).toBe(false);
  expect(arrowsBusy(el('INPUT', { type: 'search' }), 'horizontal')).toBe(true);
});

test('number, range, date and list inputs, text areas, selects, editable blocks keep both axes', () => {
  for (const type of ['number', 'range', 'date']) expect(arrowsBusy(el('INPUT', { type }), 'vertical')).toBe(true);
  expect(arrowsBusy(el('INPUT', { type: 'text', list: true }), 'vertical')).toBe(true);
  expect(arrowsBusy(el('TEXTAREA'), 'vertical')).toBe(true);
  expect(arrowsBusy(el('SELECT'), 'vertical')).toBe(true);
  expect(arrowsBusy(el('DIV', { editable: true }), 'horizontal')).toBe(true);
});

test('a dialog (the ⌘K palette), a list, a radio group keep both axes; a tab row keeps only ← →', () => {
  expect(arrowsBusy(el('INPUT', { type: 'text', role: 'dialog' }), 'vertical')).toBe(true);
  expect(arrowsBusy(el('LI', { role: 'listbox' }), 'vertical')).toBe(true);
  expect(arrowsBusy(el('BUTTON', { role: 'radiogroup' }), 'vertical')).toBe(true);
  expect(arrowsBusy(el('BUTTON', { role: 'tablist' }), 'vertical')).toBe(false);
  expect(arrowsBusy(el('BUTTON', { role: 'tablist' }), 'horizontal')).toBe(true);
  expect(arrowsBusy(el('BODY'), 'vertical')).toBe(false);
  expect(arrowsBusy(null, 'vertical')).toBe(false);
});
