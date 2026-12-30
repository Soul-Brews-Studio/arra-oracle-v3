import { useCallback, useEffect, useMemo, useState } from 'react';
import { listTenants, useT } from '@ui-oracle/shared-ui';
import { loadIngest, loadVaults, startIngest, type VaultScan } from '../../api/vaults';
import type { SpaceChoice } from './ActionBar';
import { VaultsView } from './VaultsView';
import { DEFAULT_SORT, PAGE_SIZE, chipCounts, filterVaults, nextSort, pickedTotals, sortVaults, type Chip } from './model';

/** Route /vaults: scan, review, pick, ingest. The ingest is a background job on the server; this polls it until it is done. */
export function Vaults() {
  const t = useT();
  const [scan, setScan] = useState<VaultScan | null>(null);
  const [scannedAt, setScannedAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [chip, setChip] = useState<Chip>('all');
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [spaces, setSpaces] = useState<SpaceChoice[]>([]);
  const [space, setSpace] = useState('default');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const run = useCallback(async () => {
    setStatus('loading');
    try { setScan(await loadVaults()); setScannedAt(Date.now()); setStatus('ready'); } catch { setStatus('error'); }
  }, []);
  useEffect(() => { void run(); void listTenants().then(setSpaces).catch(() => {}); }, [run]);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(id); }, []);

  const vaults = scan?.vaults ?? [];
  const counts = useMemo(() => chipCounts(vaults), [scan]);
  const rows = useMemo(() => sortVaults(filterVaults(vaults, chip), sort), [scan, chip, sort]);
  const totals = pickedTotals(vaults, picked);

  const toggle = (project: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(project)) n.add(project); return n; });
  const toggleAll = () => setPicked((s) => {
    const n = new Set(s);
    if (rows.every((v) => n.has(v.project))) for (const v of rows) n.delete(v.project); else for (const v of rows) n.add(v.project);
    return n;
  });

  async function ingest() {
    setBusy(true); setMessage(null);
    try {
      let job = await startIngest([...picked], space);
      while (job.status === 'running') {
        setMessage(t('vaults.msg.progress', { done: job.completed, total: job.projects.length }));
        await new Promise((r) => setTimeout(r, 1500));
        job = await loadIngest(job.id, job.space);
      }
      const failed = job.results.filter((r) => !r.ok).length;
      setMessage(failed ? t('vaults.msg.failed', { n: failed }) : t('vaults.msg.done', { n: job.results.length }));
      setPicked(new Set());
      void run();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally { setBusy(false); }
  }

  return <VaultsView scan={scan} status={status} agoSec={Math.max(0, Math.round((now - scannedAt) / 1000))} rows={rows} counts={counts}
    chip={chip} sort={sort} shown={shown} picked={picked}
    bar={{ ...totals, spaces, space, busy, message, onSpace: setSpace, onIngest: () => void ingest() }}
    onChip={(c) => { setChip(c); setShown(PAGE_SIZE); }} onSort={(k) => setSort((s) => nextSort(s, k))}
    onToggle={toggle} onToggleAll={toggleAll} onMore={() => setShown((n) => n + PAGE_SIZE)} onScan={() => void run()} />;
}
