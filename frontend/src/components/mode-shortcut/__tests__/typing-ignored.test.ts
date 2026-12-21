// Arrows typed in a field, or used to move in a list / radio group / tab row, never count.
import { expect, test } from 'bun:test';
import { isTypingTarget } from '../sequence';

const el = (tagName: string, role?: string) => ({ tagName, isContentEditable: false, closest: (sel: string) => (role && sel.includes(`[role=${role}]`) ? {} : null) });

test('fields and arrow-driven widgets are ignored; the page is not', () => {
  expect(isTypingTarget(el('INPUT') as unknown as EventTarget)).toBe(true);
  expect(isTypingTarget(el('TEXTAREA') as unknown as EventTarget)).toBe(true);
  expect(isTypingTarget(el('LI', 'listbox') as unknown as EventTarget)).toBe(true);
  expect(isTypingTarget(el('BUTTON', 'radiogroup') as unknown as EventTarget)).toBe(true);
  expect(isTypingTarget(el('BODY') as unknown as EventTarget)).toBe(false);
  expect(isTypingTarget(null)).toBe(false);
});
