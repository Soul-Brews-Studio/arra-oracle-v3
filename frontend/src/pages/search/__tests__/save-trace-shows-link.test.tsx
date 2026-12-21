// After a save the button area shows "Saved as trace" and a link to /traces/<id>; while saving the button is disabled.
import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import en from '../../../locales/en.json';
import { SaveTraceView, type SaveTraceState } from '../SaveTraceButton';

const draw = (state: SaveTraceState) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, createElement(SaveTraceView, { state, onSave: () => {}, t: (k: string) => (en as Record<string, string>)[k] ?? k })));

test('saved: text plus a link to the trace, no button', () => {
  const markup = draw({ status: 'saved', traceId: 'tr-9' });
  expect(markup).toContain('Saved as trace');
  expect(markup).toContain('href="/traces/tr-9"');
  expect(markup).not.toContain('data-save-trace');
});
