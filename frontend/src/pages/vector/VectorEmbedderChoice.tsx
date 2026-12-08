// Per-collection picker: which registered embedding service this collection embeds through ('' = built-in backend).
// PUT /api/vector/config/:collection { embedderService }. A refusal (unknown service, dimension mismatch) is shown
// as the server wrote it, and the select goes back to the choice the collection still has.
import { useEffect, useState } from 'react';
import { UI } from '@ui-oracle/shared-ui';
import { setCollectionEmbedderService } from '../../api/vector';
import { choiceChanged, choiceDone, choiceOptions, embedderChoiceResult } from './lib/embedderChoice';
import type { EmbedderRow } from './lib/embedders';
import { errorText } from './lib/types';
import { Field, Notice } from './ui';

export function VectorEmbedderChoice({ collectionKey, current, services, known, onChanged }: {
  collectionKey: string;
  /** The service the collection names now; undefined = the built-in backend. */
  current?: string;
  services: EmbedderRow[];
  /** False while health (where the current choice comes from) did not load: the picker waits rather than guess. */
  known: boolean;
  onChanged: () => void;
}) {
  const [draft, setDraft] = useState(current ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  useEffect(() => { setDraft(current ?? ''); }, [current]);

  async function apply() {
    setBusy(true);
    setError('');
    setDone('');
    try {
      const result = embedderChoiceResult(await setCollectionEmbedderService(collectionKey, draft));
      if (result.ok) {
        setDone(choiceDone(collectionKey, draft));
        onChanged();
      } else {
        setError(result.message);
        setDraft(current ?? '');
      }
    } catch (cause) {
      setError(errorText(cause));
      setDraft(current ?? '');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      <Field label="Embedding service">
        <div className="flex gap-2">
          <select aria-label={`Embedding service for ${collectionKey}`} className={`${UI.select} min-w-0 flex-1 cursor-pointer`}
            value={draft} disabled={busy || !known} onChange={(e) => setDraft(e.target.value)}>
            {choiceOptions(services, current).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button type="button" className={`${UI.btn} cursor-pointer`} disabled={busy || !known || !choiceChanged(current, draft)} onClick={() => void apply()}>
            {busy ? 'Applying…' : 'Apply'}
          </button>
        </div>
      </Field>
      {error && <Notice tone="err" title="Embedding service not changed.">{error}</Notice>}
      {done && !error && <Notice tone="ok">{done}</Notice>}
    </div>
  );
}
