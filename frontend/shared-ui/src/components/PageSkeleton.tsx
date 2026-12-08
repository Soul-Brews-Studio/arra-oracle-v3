import { PageShell } from './PageShell';
import { useT } from '../i18n';

/**
 * What a page looks like before its data: the same title block, tab row and column as PageHeader +
 * PageShell, in grey. Shown while auth or the first data load is pending, so the frame never jumps
 * and the user sees where things will be instead of "Loading..." (Nat 2026-11-30).
 */
export function PageSkeleton({ blocks = 3 }: { blocks?: number }) {
  const t = useT();
  const bar = 'rounded-md bg-white/[0.06] animate-pulse';
  return (
    <PageShell width="wide">
      <div aria-busy="true" aria-label={t('common.loadingPage')}>
        <div className="mb-4">
          <div className={`${bar} h-[33px] md:h-10 w-64 max-w-[70%]`} />
          <div className={`${bar} mt-2 h-6 w-96 max-w-[85%]`} />
        </div>
        <div className="mb-8 flex min-h-10 items-center gap-2">
          {[88, 120, 104].map((w) => <div key={w} className={`${bar} h-9`} style={{ width: w }} />)}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: blocks }, (_, i) => <div key={i} className={`${bar} h-28 rounded-xl`} />)}
        </div>
        <div className={`${bar} mt-6 h-64 rounded-xl`} />
      </div>
    </PageShell>
  );
}
