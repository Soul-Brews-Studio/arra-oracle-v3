// Shared export state for Overview (per-card export) and the Export tab.
import { useEffect, useState } from 'react';
import { fetchVectorExport, getExportFormats } from '../../api/vector';
import {
  acceptFor, exportFilename, FALLBACK_EXPORT_FORMATS, normalizeExportFormats, saveBlobAsDownload,
  type VectorExportFormatOption,
} from './lib/exporting';
import { errorText } from './lib/types';

export function useVectorExport() {
  const [formats, setFormats] = useState<VectorExportFormatOption[]>(FALLBACK_EXPORT_FORMATS);
  const [downloading, setDownloading] = useState<Record<string, string | undefined>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getExportFormats()
      .then((payload) => {
        const next = normalizeExportFormats(payload);
        if (active && next.length) setFormats(next);
      })
      .catch(() => { /* keep the fallback list */ });
    return () => { active = false; };
  }, []);

  async function exportCollection(collection: string, format: string) {
    setError('');
    setDownloading((cur) => ({ ...cur, [collection]: format }));
    try {
      const blob = await fetchVectorExport(collection, format, acceptFor(formats, format));
      saveBlobAsDownload(blob, exportFilename(collection, format, formats));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setDownloading((cur) => {
        const next = { ...cur };
        delete next[collection];
        return next;
      });
    }
  }

  return { formats, downloading, error, exportCollection };
}
