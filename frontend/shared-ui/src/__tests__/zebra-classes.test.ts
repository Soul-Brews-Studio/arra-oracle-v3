/**
 * Zebra rows (card #3188): the shared class strings that stripe every table and row list, in either theme.
 * Which page uses them is zebra-rows.test.tsx; this file is the strings themselves.
 */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as barrel from '../index';
import { ZEBRA_CARD_ROW, ZEBRA_ROW, ZEBRA_ROW_HOVER } from '../ui-classes';

const SOURCE = readFileSync(join(import.meta.dir, '..', 'ui-classes.ts'), 'utf-8');
const alpha = (cls: string): number => Number(/(\d+)%/.exec(cls)?.[1]);

test('every even row takes the next surface tone', () => {
  expect(ZEBRA_ROW).toMatch(/^even:bg-/);
  expect(alpha(ZEBRA_ROW)).toBe(4);
});

test('the tone is the theme text colour, so a light page keeps its zebra', () => {
  // the drawn dark row is white at 3.5%; on a white page that is nothing, and --color-text-primary is the colour every theme flips
  expect(ZEBRA_ROW).toContain('text-primary');
  expect(ZEBRA_ROW).not.toContain('white');
  expect(ZEBRA_CARD_ROW).toContain('var(--color-text-primary)');
});

test('hover on a striped row stays above the zebra tone', () => {
  expect(ZEBRA_ROW_HOVER).toMatch(/^hover:bg-/);
  expect(alpha(ZEBRA_ROW_HOVER)).toBeGreaterThan(alpha(ZEBRA_ROW));
});

test('a card row hands its card the same tone a row paints', () => {
  expect(ZEBRA_CARD_ROW.startsWith('even:[--bg-card:')).toBe(true);
  expect(alpha(ZEBRA_CARD_ROW)).toBe(alpha(ZEBRA_ROW));
});

test('each class is one whole literal in the source: Tailwind cannot see a class built from parts', () => {
  // a template literal with `${...}` inside exported fine and generated nothing (2026-12-09)
  for (const cls of [ZEBRA_ROW, ZEBRA_ROW_HOVER, ZEBRA_CARD_ROW]) expect(SOURCE).toContain(`'${cls}'`);
});

test('the barrel exports these same strings', () => {
  expect(barrel.ZEBRA_ROW).toBe(ZEBRA_ROW);
  expect(barrel.ZEBRA_ROW_HOVER).toBe(ZEBRA_ROW_HOVER);
  expect(barrel.ZEBRA_CARD_ROW).toBe(ZEBRA_CARD_ROW);
});
