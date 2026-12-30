import { AppLink, UI, useT } from '@ui-oracle/shared-ui';
import type { TraceFamily as Family, TraceLink } from './types';

const card = `mb-6 ${UI.card}`;
const head = 'mb-3 text-sm font-semibold uppercase tracking-wide text-accent';

function FamilyLink({ link, kind }: { link: TraceLink; kind: 'parent' | 'child' }) {
  return (
    <AppLink to={`/traces/${link.traceId}`} data-trace-family={kind} data-trace-id={link.traceId}
      className="flex min-w-0 items-center gap-2 text-sm text-text-primary no-underline hover:text-accent">
      <span className="text-accent">{kind === 'parent' ? '↑' : '↳'}</span>
      <span className="min-w-0 break-words">{link.query || <code className="text-xs">{link.traceId.slice(0, 8)}</code>}</span>
    </AppLink>
  );
}

/** Where a trace sits in its dig tree: the trace it was dug from, and the traces dug from it. Nothing when it has neither. */
export function TraceFamily({ family }: { family: Family }) {
  const t = useT();
  if (!family.parent && family.children.length === 0) return null;
  return (
    <section data-trace-family-section className={card}>
      <h3 className={head}>{t('traces.family.title')}</h3>
      {family.parent && (
        <div className="mb-3">
          <div className="mb-1 text-xs text-text-muted">{t('traces.family.parent')}</div>
          <FamilyLink link={family.parent} kind="parent" />
        </div>
      )}
      {family.children.length > 0 && (
        <div>
          <div className="mb-1 text-xs text-text-muted">{t('traces.family.children', { n: family.children.length })}</div>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {family.children.map((c) => <li key={c.traceId}><FamilyLink link={c} kind="child" /></li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
