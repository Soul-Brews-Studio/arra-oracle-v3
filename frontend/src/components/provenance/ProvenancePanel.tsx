import { useEffect, useState, type ReactNode } from 'react';
import { formatD, useT, UI } from '@ui-oracle/shared-ui';
import { fetchProvenance, type Provenance } from '../../api/content-types';
import { lateness, openHref, orDash, saidMs, valueText } from './provenanceModel';

function Row({ label, children, mono = false }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-sm">
      <dt className="shrink-0 text-text-secondary">{label}</dt>
      <dd className={`min-w-0 break-words text-right ${mono ? 'font-mono text-xs' : ''}`}>{children}</dd>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-border py-3 first:border-t-0">
      <h4 className="mb-1 font-mono text-[11px] uppercase tracking-wider text-text-muted">{title}</h4>
      <dl>{children}</dl>
    </section>
  );
}

/** The panel itself: pure, takes the facts. Empty values show "—", never hide the row. */
export function ProvenanceView({ p }: { p: Provenance }) {
  const t = useT();
  const said = saidMs(p.said_at);
  const late = lateness(said, p.ingested_at);
  const when = (ms: number | null) => (ms === null ? '—' : formatD(ms, { year: 'numeric', month: 'short', day: 'numeric' }));
  const href = openHref(p.source_ref);
  return (
    <aside aria-label={t('provenance.title')} data-provenance className={`${UI.card}`}>
      <header className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-text-primary">{t('provenance.title')}</h3>
        <span className="rounded-full border border-border px-2.5 py-0.5 font-mono text-xs text-text-secondary">{orDash(p.veracity)}</span>
      </header>
      <Group title={t('provenance.who')}>
        <Row label={t('provenance.saidBy')}>{orDash(p.said_by)}</Row>
        <Row label={t('provenance.postedBy')}>{orDash(p.posted_by)}</Row>
        <Row label={t('provenance.ingestedBy')}>{orDash(p.ingested_by)}</Row>
      </Group>
      <Group title={t('provenance.where')}>
        <Row label={t('provenance.room')}>{orDash(p.room)}</Row>
        <Row label={t('provenance.project')} mono>{orDash(p.project)}</Row>
        <Row label={t('provenance.machine')} mono>{orDash(p.machine)}</Row>
      </Group>
      <Group title={t('provenance.when')}>
        <Row label={t('provenance.said')}>{when(said)}</Row>
        <Row label={t('provenance.ingested')}>
          {when(p.ingested_at)}{late && <span className="ml-2 text-text-muted">{late.same ? t('provenance.sameDay') : t('provenance.daysLater', { count: late.days })}</span>}
        </Row>
      </Group>
      <Group title={t('provenance.source')}>
        <Row label={t('provenance.ref')} mono>
          {orDash(p.source_ref)}
          {href && <a href={href} target="_blank" rel="noopener noreferrer" className="ml-2 cursor-pointer text-accent no-underline hover:underline">{t('provenance.open')}</a>}
        </Row>
        <Row label={t('provenance.file')} mono>{orDash(p.source_kind === 'file' ? p.source_ref : null)}</Row>
      </Group>
    </aside>
  );
}

/** "<TYPE> FIELDS": the type's own fields of this document. Always drawn once the type is known. */
export function TypeFields({ p }: { p: Provenance }) {
  const t = useT();
  if (!p.type) return null;
  const entries = Object.entries(p.fields);
  return (
    <section className="mt-10 border-t border-border pt-6" data-type-fields>
      <h3 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-text-muted">{t('provenance.typeFields', { type: p.type.toUpperCase() })}</h3>
      {entries.length === 0 ? <p className="text-sm text-text-muted">—</p> : (
        <dl>{entries.map(([name, value]) => <Row key={name} label={name} mono>{valueText(value)}</Row>)}</dl>
      )}
    </section>
  );
}

/** Loads the facts of one document; renders nothing until they arrive or when the server has none (an older server). */
export function useProvenance(id: string | undefined): Provenance | null {
  const [p, setP] = useState<Provenance | null>(null);
  useEffect(() => {
    setP(null);
    if (!id) return;
    let live = true;
    fetchProvenance(id).then((next) => { if (live) setP(next); }, () => {});
    return () => { live = false; };
  }, [id]);
  return p;
}
