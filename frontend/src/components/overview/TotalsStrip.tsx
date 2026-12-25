import type { ReactNode } from 'react';
import type { Stats } from '../../api/oracle';
import { useT } from '@ui-oracle/shared-ui';
import { CountCard, filesOf } from './CountCard';

/**
 * How many records and documents the knowledge base holds: Documents, Learnings, Retros, Principles. One strip, used by
 * the Advanced home and by Summary (Nat 2026-12-21: the totals sit between the search box and Activity). Summary adds
 * its own status and embeddings cards after these through `children`.
 */
export function TotalsStrip({ stats, spaces, children }: { stats: Stats | null; spaces?: number; children?: ReactNode }) {
  const t = useT();
  const chunks = (type: string) => (stats?.by_type ? stats.by_type[type] ?? 0 : null);
  return (
    <div className="mb-8">
    <div data-totals className="grid grid-cols-2 md:grid-cols-3 gap-4">
      <CountCard label="Documents" chunks={stats?.total ?? null} files={filesOf(stats?.by_type_files)} />
      <CountCard label="Learnings" chunks={chunks('learning')} files={filesOf(stats?.by_type_files, ['learning'])} />
      <CountCard label="Retros" chunks={chunks('retro')} files={filesOf(stats?.by_type_files, ['retro'])} />
      <CountCard label="Principles" chunks={chunks('principle')} files={filesOf(stats?.by_type_files, ['principle'])} />
      {children}
    </div>
    {spaces ? <p data-totals-spaces className="mt-2 text-xs text-text-muted">{t('home.allSpaces', { n: spaces })}</p> : null}
    </div>
  );
}
