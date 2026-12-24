import { Link } from 'react-router-dom';
import { UI, useT } from '@ui-oracle/shared-ui';

/** A tier with no notes yet (Paper S4): says so, and offers the first note on it (not on Archive or Superseded, which only hold notes). */
export function EmptyTier({ title, tierKey, searching, onNew }: { title: string; tierKey: string; searching: boolean; onNew?: () => void }) {
  const t = useT();
  return (
    <div className="rounded-xl border border-border bg-bg-card px-6 py-12 text-center">
      <h2 className="text-lg font-semibold text-text-primary">{searching ? t('tiers.noMatch', { tier: title }) : t('tiers.empty', { tier: title })}</h2>
      {!searching && onNew && (
        <>
          <p className="mx-auto mt-2 max-w-xl text-sm text-text-secondary">{t('tiers.emptyHint', { key: tierKey })}</p>
          <button type="button" onClick={onNew} className={`${UI.btnPrimary} mt-5 cursor-pointer`}>{t('tiers.newOn', { tier: title })}</button>
        </>
      )}
    </div>
  );
}

/** A tier reached by URL while its switch is off: its notes are kept, the way back is the editor. */
export function OffTier({ title, tierKey }: { title: string; tierKey: string }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-border px-5 py-4">
      <p className="text-base text-text-primary">
        <span className="mr-3 font-mono text-xs text-text-muted">/memory?tier={tierKey}</span>
        {t('tiers.off', { tier: title })}
      </p>
      <Link to="/settings/tiers" className={`${UI.btn} !border-accent/60 !text-accent no-underline`}>{t('tiers.edit')}</Link>
    </div>
  );
}

/** The frame the note rows share: one panel, a hairline between two notes. No `overflow-hidden`: a row's menu opens past the edge. */
export const NOTE_LIST = 'divide-y divide-border rounded-xl border border-border bg-bg-card';

/** Loading: the same panel with three grey rows, never a spinner over the tabs. */
export function SkeletonCards() {
  const t = useT();
  return (
    <ul className={NOTE_LIST} aria-busy="true" aria-label={t('common.loading')}>
      {[0, 1, 2].map((i) => (
        <li key={i} className="grid gap-3 px-4 py-5 motion-safe:animate-pulse sm:px-5">
          <span className="block h-4 w-2/5 rounded bg-text-primary/[8%]" />
          <span className="block h-3 w-4/5 rounded bg-text-primary/[5%]" />
          <span className="block h-3 w-1/4 rounded bg-text-primary/[5%]" />
        </li>
      ))}
    </ul>
  );
}
