/** #3026 (2a): keyword concepts match whole words, not substrings. */
import { expect, test } from 'bun:test';
import { extractConcepts } from '../../../src/indexer/concepts.ts';

test('latest / rapid / prefix / tissue / explanation do not become test / api / fix / issue / plan', () => {
  const concepts = extractConcepts('the latest rapid prefix tissue explanation');
  for (const kw of ['test', 'api', 'fix', 'issue', 'plan']) expect(concepts).not.toContain(kw);
});

test('whole words and plain inflections still match', () => {
  const concepts = extractConcepts('tests fixed the API; debugging planned issues');
  for (const kw of ['test', 'fix', 'api', 'debug', 'plan', 'issue']) expect(concepts).toContain(kw);
});
