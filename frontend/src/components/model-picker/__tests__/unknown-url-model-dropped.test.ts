// #3179: a link can name a collection this server has switched off or never had. The server would refuse it (400) and the
// page would show nothing under a picker that says something else, so the page drops that ?model= and the primary answers.
import { expect, test } from 'bun:test';
import { withoutUnknownModel } from '../urlModel';

const KNOWN = ['gemma-ane', 'bge-m3'];
const fix = (url: string, known = KNOWN) => withoutUnknownModel(new URLSearchParams(url), known)?.toString() ?? null;

test('a model the server does not offer is taken out; the query stays', () => {
  expect(fix('q=trust&model=nomic')).toBe('q=trust');
});

test('an offered collection, multi, and a URL with no model are left alone', () => {
  expect(fix('q=trust&model=bge-m3')).toBeNull();
  expect(fix('q=trust&model=multi')).toBeNull();
  expect(fix('q=trust')).toBeNull();
});

test('when the list is not known (the config could not be read) the link is not second-guessed', () => {
  expect(fix('q=trust&model=nomic', [])).toBeNull();
});
