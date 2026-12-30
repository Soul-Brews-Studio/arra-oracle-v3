import { useEffect, useRef } from 'react';
import { DEFAULT_SPACE_ID, UI, getTenantToken, loadAgain, pickSpace, useT, type SpaceRefusal } from '@ui-oracle/shared-ui';
import { askHost } from '../api/host';
import { refusalReasonText, refusalTitle } from './refusal-title';
import { TenantTokenCard } from './TenantTokenCard';

/** Another tab saved the token or took it away: what the notice says is old then, so look again. (The card below loads the page itself.) */
function useOtherTabs(): void {
  useEffect(() => {
    const before = getTenantToken();
    const look = () => { if (getTenantToken() !== before) loadAgain(); };
    window.addEventListener('storage', look);
    return () => window.removeEventListener('storage', look);
  }, []);
}

/**
 * The server keeps the chosen space to itself (shared-ui space-refusal.ts): the reason, and one click back to the default space.
 * It stands in place of every page, because none of them has anything to draw and an empty page would look like an empty space.
 * It never goes back by itself: what a person then writes for the private space would land in the default one, open to everybody.
 * So the keyboard starts on the title, not on the button.
 */
export function RefusedLanding({ refusal }: { refusal: SpaceRefusal }) {
  const t = useT();
  const { space, reason } = refusal;
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  useOtherTabs();
  return (
    <main data-space-refused={reason} className="min-h-screen flex items-center justify-center p-6">
      <div className="bg-bg-card border border-border rounded-2xl p-6 sm:p-10 max-w-[560px] w-full text-center">
        <h1 ref={title} tabIndex={-1} aria-describedby="refused-why" className="text-2xl font-semibold text-text-primary mb-3 break-words outline-none">{refusalTitle(t, refusal)}</h1>
        <p id="refused-why" className="text-text-secondary mb-6 break-words">{refusalReasonText(t, refusal)}</p>
        <div className="flex flex-wrap gap-3 justify-center">
          {space && <button type="button" onClick={() => pickSpace(DEFAULT_SPACE_ID)} className={UI.btnPrimary}>{t('gate.refused.back')}</button>}
          <button type="button" onClick={loadAgain} className={UI.btn}>{t('state.loadAgain')}</button>
          <button type="button" onClick={() => { void askHost(); }} className={UI.btn}>{t('gate.changeHost')}</button>
        </div>
        {reason !== 'closed' && (
          <details open={!space} className="mt-8 text-left">
            <summary className="mb-4 cursor-pointer text-center text-sm text-text-secondary hover:text-text-primary">{t('gate.refused.haveToken')}</summary>
            <TenantTokenCard onChange={loadAgain} />
          </details>
        )}
      </div>
    </main>
  );
}
