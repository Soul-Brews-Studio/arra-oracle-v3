// Vector export: pick a collection and a format, download it.
import { useEffect, useState } from 'react';
import { getIndexModels } from '../../api/vector';
import { exportStatus, formatLabelFor } from './lib/exporting';
import { collectionLabel, collectionsFromModels, type VectorCollectionOption } from './lib/search';
import { errorText, type LoadState } from './lib/types';
import { useVectorExport } from './useVectorExport';
import { Card, Field, inputCls, Loading, Notice, primaryBtn } from './ui';

export function VectorExport() {
  const [collections, setCollections] = useState<VectorCollectionOption[]>([]);
  const [collection, setCollection] = useState('');
  const [format, setFormat] = useState('');
  const [state, setState] = useState<LoadState>('loading');
  const [error, setError] = useState('');
  const exporter = useVectorExport();
  const chosenFormat = exporter.formats.some((f) => f.format === format) ? format : exporter.formats[0]?.format ?? 'json';

  useEffect(() => {
    let active = true;
    getIndexModels()
      .then((res) => {
        if (!active) return;
        const next = collectionsFromModels(res, false);
        setCollections(next);
        setCollection((cur) => cur || next[0]?.collection || '');
        setState('ready');
      })
      .catch((cause) => {
        if (!active) return;
        setError(errorText(cause));
        setState('error');
      });
    return () => { active = false; };
  }, []);

  const busy = Boolean(exporter.downloading[collection]);
  const label = formatLabelFor(exporter.formats, chosenFormat);

  return (
    <Card label="Export" title="Download a collection" className="max-w-2xl">
      {state === 'loading' && <Loading>Loading vector collections…</Loading>}
      {error && <Notice tone="err" title="Could not load vector export options.">{error}</Notice>}
      {state !== 'loading' && (
        <div className="grid gap-3">
          <Field label="Collection">
            <select aria-label="Export collection" className={inputCls} value={collection} onChange={(e) => setCollection(e.target.value)}>
              {collections.length
                ? collections.map((c) => <option key={c.collection} value={c.collection}>{collectionLabel(c)}</option>)
                : <option value="">No collections loaded</option>}
            </select>
          </Field>
          <Field label="Format">
            <select aria-label="Export format" className={inputCls} value={chosenFormat} onChange={(e) => setFormat(e.target.value)}>
              {exporter.formats.map((f) => <option key={f.format} value={f.format}>{f.label}</option>)}
            </select>
          </Field>
          <p className="font-mono text-[13px] text-text-secondary">{exportStatus(state, collections.length, collection, label)}</p>
          {exporter.error && <Notice tone="err" title="Vector export failed.">{exporter.error}</Notice>}
          <div>
            <button type="button" className={primaryBtn} disabled={!collection || busy || exporter.formats.length === 0}
              onClick={() => void exporter.exportCollection(collection, chosenFormat)}>
              {busy ? `Downloading ${label}…` : 'Export'}
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
