// Shared export state for Overview (per-card export) and the Export tab.
import { useEffect, useState } from 'react';
import { fetchVectorExport, getExportFormats } from '../../api/vector';
import {
  acceptFor, exportFilename, FALLBACK_EXPORT_FORMATS, loadExportFormats, saveBlobAsDownload,
  type VectorExportFormatOption,
} from './lib/exporting';
import { errorText } from './lib/types';
import { useIsAdmin } from '../../hooks/useIsAdmin';

export function useVectorExport() {
  const [formats, setFormats] = useState<VectorExportFormatOption[]>(FALLBACK_EXPORT_FORMATS);
  const [downloading, setDownloading] = useState<Record<string, string | undefined>>({});
  const [error, setError] = useState('');

  const admin = useIsAdmin();

  useEffect(() => {
    let active = true;
    void loadExportFormats(admin, getExportFormats).then((next) => { if (active && next.length) setFormats(next); });
    return () => { active = false; };
  }, [admin]);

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

  return { admin, formats, downloading, error, exportCollection };
}
