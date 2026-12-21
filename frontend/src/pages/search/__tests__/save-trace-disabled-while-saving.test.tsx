// While a save is in flight the button is disabled, so one click makes one trace.
import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import en from '../../../locales/en.json';
import { SaveTraceView, type SaveTraceState } from '../SaveTraceButton';

const draw = (state: SaveTraceState) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, createElement(SaveTraceView, { state, onSave: () => {}, t: (k: string) => (en as Record<string, string>)[k] ?? k })));

test('idle shows the button, saving disables it', () => {
  expect(draw({ status: 'idle' })).toContain('Save as trace');
  expect(draw({ status: 'saving' })).toMatch(/<button[^>]*disabled/);
});
