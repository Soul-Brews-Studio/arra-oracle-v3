import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * WCAG 2.2 AA for the theme tokens (dark), read from index.css itself so a token edit that drops a pair
 * below the line fails here. Text needs 4.5:1, UI parts (caret, pill border, underline) 3:1.
 * Origin: --color-text-muted was #666 (3.4:1) and the header caret 20% accent (1.4:1), 2026-12-06.
 */
const css = readFileSync(resolve(import.meta.dir, '../index.css'), 'utf-8');
const token = (name: string): string => {
  const m = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{3,6})`));
  if (!m) throw new Error(`token --color-${name} not found`);
  const h = m[1].slice(1);
  return h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
};
const rgb = (h: string) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** fg at `alpha` over bg, as the browser composites it. */
const over = (fg: string, alpha: number, bg: string) =>
  rgb(fg).map((v, i) => Math.round(v * alpha + rgb(bg)[i] * (1 - alpha)).toString(16).padStart(2, '0')).join('');

describe('theme token contrast (dark)', () => {
  const page = token('bg-primary');
  const card = token('bg-card');
  const accent = token('accent');
  const tray = over(accent, 0.05, page); // header submenu tray, bg-accent/5
  const pill = over(accent, 0.12, page); // active menu pill, bg-accent/[0.12]

  const text: [string, string, string][] = [
    ['text-primary on page', token('text-primary'), page],
    ['text-secondary on page', token('text-secondary'), page],
    ['text-secondary on tray', token('text-secondary'), tray],
    ['text-muted on page', token('text-muted'), page],
    ['text-muted on card', token('text-muted'), card],
    ['accent on active pill', accent, pill],
  ];
  for (const [name, fg, bg] of text) test(`${name} >= 4.5`, () => expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5));

  test('caret and pill border (accent at 60%) >= 3 against page and tray', () => {
    const caret = over(accent, 0.6, page);
    expect(ratio(caret, page)).toBeGreaterThanOrEqual(3);
    expect(ratio(caret, tray)).toBeGreaterThanOrEqual(3);
  });
});
