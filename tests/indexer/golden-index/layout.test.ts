// #3388: the ids and projects of a whole-root run over a made-up root with every layout the indexer knows (root ψ, project vaults,
// crew, links inside a vault, a ψ kept in a vault repo). layout.golden.json was recorded before vault-scope.ts existed.
import { expect, test } from 'bun:test';
import golden from './layout.golden.json';
import { layoutRows } from './layout.ts';

test('ids and projects are as recorded', () => {
  expect(layoutRows()).toEqual(golden);
});
