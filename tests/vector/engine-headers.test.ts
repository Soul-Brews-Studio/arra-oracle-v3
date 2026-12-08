/** The headers core sends a plugin engine (#3143): the collection, and settings without a single secret. */
import { describe, expect, test } from 'bun:test';
import { COLLECTION_HEADER, ENGINE_CONFIG_HEADER, engineRequestHeaders, engineSettings } from '@/vector/engine-headers.ts';

describe('engineRequestHeaders', () => {
  test('the collection name, and no config header when there are no settings', () => {
    expect(engineRequestHeaders('docs_bge', {})).toEqual({ 'x-arra-collection': 'docs_bge' });
    expect(COLLECTION_HEADER).toBe('x-arra-collection');
  });

  test('settings travel as ASCII JSON in one header', () => {
    const headers = engineRequestHeaders('c', { embeddingModel: 'bge-m3', dataPath: '/data/ψ/q', pythonVersion: '3.12', cfAccountId: 'acct-1' });
    expect(headers[ENGINE_CONFIG_HEADER]).toMatch(/^[\x20-\x7e]+$/); // latin1 only: fetch refuses anything else
    expect(JSON.parse(headers[ENGINE_CONFIG_HEADER])).toEqual({ model: 'bge-m3', dataPath: '/data/ψ/q', pythonVersion: '3.12', cfAccountId: 'acct-1' });
  });

  test('no key, token or url credential ever goes in a header', () => {
    const headers = engineRequestHeaders('c', {
      qdrantUrl: 'https://user:hunter2@qdrant.example:6333/?api-key=hunter2', qdrantApiKey: 'SECRET-KEY', cfApiToken: 'SECRET-TOKEN', cfAccountId: 'acct-1',
      proxyEndpoint: 'http://user:hunter2@engine/',
    });
    const sent = JSON.stringify(headers);
    for (const secret of ['SECRET-KEY', 'SECRET-TOKEN', 'hunter2', 'user']) expect(sent).not.toContain(secret);
    expect(JSON.parse(headers[ENGINE_CONFIG_HEADER])).toEqual({ qdrantUrl: 'https://qdrant.example:6333', cfAccountId: 'acct-1' });
    expect(Object.keys(engineSettings({ qdrantApiKey: 'k', cfApiToken: 't' } as never))).toEqual([]);
  });

  test('a collection name that is not ASCII is percent-encoded, an ASCII one is left alone', () => {
    expect(engineRequestHeaders('ความรู้', {})['x-arra-collection']).toBe(encodeURIComponent('ความรู้'));
    expect(engineRequestHeaders('a b_c-1', {})['x-arra-collection']).toBe('a b_c-1');
  });
});
