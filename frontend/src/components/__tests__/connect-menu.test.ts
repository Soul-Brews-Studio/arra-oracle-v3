// "Connect" is in the menu both ways: its own group in Oracle mode, and the Settings tab after Access in Advanced.
import './mode-kit';
import { expect, test } from 'bun:test';
import { DEFAULT_SECTIONS, sectionFor } from '@ui-oracle/shared-ui';
import { sectionsForMode } from '../../../shared-ui/src/sections-mode';

test('Oracle mode draws a Connect group with /connect, after Memory', () => {
  const sections = sectionsForMode(DEFAULT_SECTIONS, 'oracle');
  expect(sections.map((s) => s.key)).toEqual(['feed', 'search', 'memory', 'connect', 'settings']);
  expect(sections.find((s) => s.key === 'connect')).toEqual({ key: 'connect', label: 'Connect', tabs: [{ label: 'Connect', path: '/connect' }] });
});

test('Advanced has it as the Settings tab after Access', () => {
  const settings = sectionsForMode(DEFAULT_SECTIONS, 'advanced').find((s) => s.key === 'settings')!;
  expect(settings.tabs.slice(0, 2).map((tab) => tab.path)).toEqual(['/settings', '/connect']);
  expect(sectionFor('/connect')?.key).toBe('settings');
});
