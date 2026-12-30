// #3179: with no ?model= in the URL the picker shows the server's primary collection; a link that names one shows that.
import { expect, test } from 'bun:test';
import { drawPicker, drawnOptions, SERVER } from './kit';
import { modelFromUrl } from '../urlModel';

const chosen = (url: string, body: unknown = SERVER) => drawnOptions(drawPicker(body, modelFromUrl(new URLSearchParams(url)))).filter((o) => o.selected).map((o) => o.value);

test('no ?model=: the primary is the chosen entry', () => {
  expect(chosen('q=trust')).toEqual(['gemma-ane']);
  expect(chosen('')).toEqual(['gemma-ane']);
});

test('the primary is whichever collection the server marks, not a fixed name', () => {
  const moved = structuredClone(SERVER);
  Object.assign(moved.config.collections['gemma-ane'], { primary: false });
  Object.assign(moved.config.collections['bge-m3'], { primary: true });
  expect(chosen('q=trust', moved)).toEqual(['bge-m3']);
});

test('?model= in a reloaded or shared link is the chosen entry', () => {
  expect(chosen('q=trust&model=bge-m3')).toEqual(['bge-m3']);
  expect(chosen('q=trust&model=multi')).toEqual(['multi']);
});

test('a model the list does not offer never becomes the chosen entry: the primary stays', () => {
  expect(chosen('q=trust&model=nomic')).toEqual(['gemma-ane']);
});
