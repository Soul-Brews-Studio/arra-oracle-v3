/** #3125: the warning a saved config gets for a removed provider: the install sentence, gone once the plugin's service is registered. */
import { afterEach, expect, test } from 'bun:test';
import { movedEmbedderWarning } from '@/vector/embedder-moved-service.ts';
import { registerEmbedder, unregisterEmbedder } from '@/vector/embedder-registry.ts';

afterEach(() => { unregisterEmbedder('embed:arra-embed-openai'); });

test('a removed provider with its plugin missing is warned with the install sentence, whatever the case', () => {
  expect(movedEmbedderWarning(' OpenAI ')).toContain('moved to plugin arra-embed-openai');
  expect(movedEmbedderWarning('gemini')).toContain('left core and no plugin provides it');
});

test('once the plugin registers its service the name embeds through it and nothing is warned', () => {
  registerEmbedder({ name: 'embed:arra-embed-openai', endpoint: 'http://127.0.0.1:9', plugin: 'arra-embed-openai' });
  expect(movedEmbedderWarning('openai')).toBeUndefined();
});

test('a provider core builds, or something that is no string, is not warned', () => {
  for (const value of ['ollama', 'local', 'none', '', undefined, 3]) expect(movedEmbedderWarning(value)).toBeUndefined();
});
