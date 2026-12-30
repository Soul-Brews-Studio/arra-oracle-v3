// Shared by the model-picker tests: the real English catalog, a config body shaped like the server's, and the
// picker drawn from such a body the way a page draws it.
import { renderToStaticMarkup } from 'react-dom/server';
import { registerCatalog, setLocale } from '@ui-oracle/shared-ui';
import en from '../../../locales/en.json';
import { paletteCollections } from '../../palette/collections';
import { ModelPicker } from '../ModelPicker';
import { chosenModel, offeredModels } from '../options';

registerCatalog('en', en as Record<string, string>);
setLocale('en');

const collection = (name: string, model: string, flags: object = {}) => ({ collection: name, model, provider: 'ollama', adapter: 'sqlite-vec', ...flags });

/** What GET /api/v1/vector/config answers (the parts the picker reads): one primary, one more enabled, one switched off. */
export const SERVER = {
  config: {
    collections: {
      'bge-m3': collection('oracle_knowledge_bge_m3', 'bge-m3'),
      'gemma-ane': collection('oracle_knowledge_gemma_ane', 'embeddinggemma', { primary: true }),
      nomic: collection('oracle_knowledge', 'nomic-embed-text', { enabled: false }),
    },
  },
  doc_counts: { 'bge-m3': 703, 'gemma-ane': 95163, nomic: 0 },
  health: { 'bge-m3': { ok: true, status: 'ok' }, 'gemma-ane': { ok: true, status: 'ok' }, nomic: { ok: false, status: 'disabled' } },
};

/** The picker as a page draws it from a config body; `asked` is what the URL names. */
export function drawPicker(body: unknown, asked?: string, multi = true): string {
  const { options, primary } = paletteCollections(body);
  const value = chosenModel(asked, offeredModels(options, multi), primary);
  return renderToStaticMarkup(<ModelPicker collections={options} value={value} onChange={() => {}} multi={multi} />);
}

/** The choices of drawn markup, in order: `<option>`s of the list, or the radio buttons of the button row (up to SEGMENT_MAX). */
export function drawnOptions(markup: string): Array<{ value: string; label: string; selected: boolean }> {
  const options = [...markup.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map(([, attrs, label]) => ({
    value: /value="([^"]*)"/.exec(attrs)?.[1] ?? '',
    label,
    selected: /\bselected\b/.test(attrs),
  }));
  if (options.length) return options;
  return [...markup.matchAll(/<button([^>]*role="radio"[^>]*)>([^<]*)<\/button>/g)].map(([, attrs, label]) => ({
    value: /data-key="([^"]*)"/.exec(attrs)?.[1] ?? '',
    label: label.replace(/&#x27;/g, "'").replace(/&amp;/g, '&'),
    selected: /aria-checked="true"/.test(attrs),
  }));
}
