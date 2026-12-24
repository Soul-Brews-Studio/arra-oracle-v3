// The picker's list, read once per page from the server (#3179).
import { useEffect, useState } from 'react';
import { API_BASE } from '../../api/oracle';
import { loadPaletteCollections, type PaletteCollections } from '../palette/collections';

/** `loading` until the server answers; `failed` when it could not be asked (then `options` is empty, not "none enabled"). */
export type ModelChoices = PaletteCollections & { status: 'loading' | 'ready' | 'failed' };

const NONE = { options: [], primary: null };

export function useModelChoices(): ModelChoices {
  const [choices, setChoices] = useState<ModelChoices>({ ...NONE, status: 'loading' });
  useEffect(() => {
    let active = true;
    loadPaletteCollections(`${API_BASE}/v1`)
      .then((loaded) => { if (active) setChoices(loaded ? { ...loaded, status: 'ready' } : { ...NONE, status: 'failed' }); })
      .catch(() => { if (active) setChoices({ ...NONE, status: 'failed' }); });
    return () => { active = false; };
  }, []);
  return choices;
}
