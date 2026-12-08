/**
 * The translation build check (#3161; scripts/i18n-keys.ts). FAILS on: a `t('…')` key the source language `en` does not have,
 * a key that is not a literal (cannot be checked), a `th` key that `en` does not have (a typo), a placeholder `th` dropped or
 * invented, a menu label of the default menu with no `en` entry. REPORTS (never fails): `en` keys `th` has not translated yet.
 */
import { describe, expect, test } from 'bun:test';
import { DEFAULT_SECTIONS } from '../../frontend/shared-ui/src/sections.ts';
import { baseKey, blankComments, has, placeholders, report, scan } from '../../scripts/i18n-keys.ts';

const r = report();
const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

describe('the Studio sources against the catalogs', () => {
  test('the check really reads the sources (it would pass vacuously on an empty scan)', () => {
    expect(r.keys.length).toBeGreaterThan(100);
    expect(r.uses.some((use) => use.file.includes('shared-ui/src/components/AppHeader/AppHeader.tsx'))).toBe(true);
    expect(r.uses.some((use) => use.file.includes('src/pages/Plugins.tsx'))).toBe(true);
  });

  test('every key used in frontend/src and shared-ui is in en', () => {
    expect(r.missingInEn).toEqual([]);
  });

  test('every key is a literal the check can read', () => {
    expect(r.problems).toEqual([]);
  });

  test('th has no key en lacks', () => {
    expect(r.orphansInTh).toEqual([]);
  });

  test('a th string keeps the {placeholders} of its en string', () => {
    const wrong = Object.entries(r.th).filter(([key, text]) => {
      const source = r.en[key] ?? r.en[`${baseKey(key)}_other`];
      return source !== undefined && placeholders(text).join() !== placeholders(source).join();
    }).map(([key]) => key);
    expect(wrong).toEqual([]);
  });

  test('every catalog string is a non-empty string', () => {
    for (const catalog of [r.en, r.th]) for (const [key, text] of Object.entries(catalog)) { expect(typeof text, key).toBe('string'); expect(text.length, key).toBeGreaterThan(0); }
  });

  test('th keys not translated yet are REPORTED, not failed', () => {
    if (r.missingInTh.length) console.warn(`i18n: ${r.missingInTh.length} en keys have no th yet:\n  ${r.missingInTh.join('\n  ')}`);
    expect(Array.isArray(r.missingInTh)).toBe(true);
  });
});

describe('the default menu (labels are data, so the keys are built from them)', () => {
  const sections = DEFAULT_SECTIONS.map((s) => `menu.section.${slug(s.label)}`);
  const tabs = DEFAULT_SECTIONS.flatMap((s) => s.tabs.map((tab) => `menu.tab.${slug(tab.label)}`));

  test('every section and tab of the default menu has an en label', () => {
    expect([...sections, ...tabs].filter((key) => !has(r.en, key))).toEqual([]);
  });

  test('...and a th label, reported when it lacks one', () => {
    const lacking = [...sections, ...tabs].filter((key) => !has(r.th, key));
    if (lacking.length) console.warn(`i18n: menu labels with no th yet: ${lacking.join(', ')}`);
    expect(lacking).toEqual([]);   // the shipped menu is translated; a new default tab brings its th with it
  });
});

describe('the scanner itself', () => {
  const keys = (text: string) => scan('x.tsx', text).uses.map((use) => use.key);

  test('finds a literal key, in single or double quotes, with or without variables', () => {
    expect(keys(`t('a.b'); t("c.d", { n: 1 });`)).toEqual(['a.b', 'c.d']);
  });
  test('finds both keys of a ternary and a key inside JSX', () => {
    expect(keys(`<b>{t(on ? 'a.on' : 'a.off', { x: 1 })}</b>`)).toEqual(['a.on', 'a.off']);
  });
  test('does not take `.t(`, `fmt(`, `at(`, or a parameter named t', () => {
    expect(keys(`x.t('a.b'); fmt('c.d'); at('e.f'); items.map((t) => t.label); const t = useT();`)).toEqual([]);
  });
  test('a comment is not a use', () => {
    expect(keys(`// t('a.b')\n/* t('c.d') */\nt('e.f'); const url = 'https://x.y/z'; t('g.h');`)).toEqual(['e.f', 'g.h']);
    expect(blankComments('a // b\nc')).toBe('a     \nc');
  });
  test('a key made at run time, or a plain sentence, is a problem', () => {
    expect(scan('x.tsx', 't(`a.${b}`)').problems).toHaveLength(1);
    expect(scan('x.tsx', 't(name)').problems).toHaveLength(1);
    expect(scan('x.tsx', "t('Hello there')").problems).toHaveLength(1);
    expect(scan('x.tsx', "t('A.b')").problems).toHaveLength(1);
  });
  test('reports the line', () => {
    expect(scan('x.tsx', "\n\nt('a.b')").uses[0].line).toBe(3);
  });
  test('a plural key is there when its `_other` is', () => {
    expect(has({ 'a.n_other': 'x' }, 'a.n')).toBe(true);
    expect(has({ 'a.n_one': 'x' }, 'a.n')).toBe(false);
    expect(has({ 'a.n': 'x' }, 'a.n')).toBe(true);
  });
});
