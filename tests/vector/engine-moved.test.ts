/** An engine that moved to a plugin fails with the plugin to install (#3143); every other unknown name keeps its old text. */
import { afterEach, describe, expect, test } from 'bun:test';
import { MOVED_VECTOR_ENGINES, unknownVectorEngineMessage } from '@/vector/engine-moved.ts';
import { createVectorStore } from '@/vector/factory.ts';

const moved = { qdrant: { plugin: 'arra-vector-qdrant', repo: 'Soul-Brews-Studio/arra-vector-qdrant' } };
afterEach(() => { delete MOVED_VECTOR_ENGINES.zeta; });

describe('unknownVectorEngineMessage', () => {
  test('a name that moved says which plugin to install and how', () => {
    expect(unknownVectorEngineMessage('qdrant', ['lancedb'], moved)).toBe(
      'vector engine "qdrant" moved to plugin arra-vector-qdrant (Soul-Brews-Studio/arra-vector-qdrant), which is not installed. '
      + 'Install it: POST /api/plugins/install {"source":"Soul-Brews-Studio/arra-vector-qdrant","enable":true}, or the Studio Plugins page, Available tab',
    );
  });
  test('any other name keeps the old text with the list of engines', () => {
    expect(unknownVectorEngineMessage('zeta', ['lancedb', 'proxy'], moved)).toBe('unknown vector engine "zeta" (ORACLE_VECTOR_DB or vector-server.json adapter); use one of: lancedb, proxy');
    expect(unknownVectorEngineMessage('toString', ['lancedb'], moved)).toContain('unknown vector engine "toString"'); // not a table lookup through Object.prototype
  });
});

describe('createVectorStore', () => {
  test('a moved name that no plugin provides throws the install message', () => {
    MOVED_VECTOR_ENGINES.zeta = { plugin: 'arra-vector-zeta', repo: 'Soul-Brews-Studio/arra-vector-zeta' };
    expect(() => createVectorStore({ type: 'zeta' as never, collectionName: 'c' })).toThrow('moved to plugin arra-vector-zeta (Soul-Brews-Studio/arra-vector-zeta), which is not installed');
  });
});
