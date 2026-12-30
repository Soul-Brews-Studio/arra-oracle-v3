// Shared by the SaveTraceView tests: draw the button area for a state, with the English strings.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import en from '../../../locales/en.json';
import { SaveTraceView, type SaveTraceState } from '../SaveTraceButton';

export const tEn = (k: string) => (en as Record<string, string>)[k] ?? k;

export const draw = (state: SaveTraceState, everything = false) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, createElement(SaveTraceView, { state, onSave: () => {}, t: tEn, everything })));

/** A state holder for runSave: get/set plus every state it went through. */
export function holder(start: SaveTraceState = { status: 'idle' }) {
  let state = start;
  const seen: SaveTraceState[] = [];
  return { get: () => state, set: (next: SaveTraceState) => { state = next; seen.push(next); }, seen };
}
