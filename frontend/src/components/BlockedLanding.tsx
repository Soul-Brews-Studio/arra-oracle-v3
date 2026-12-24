import { UI } from '@ui-oracle/shared-ui';
import { hostLabel } from '../api/host';
import type { LocalNetworkState } from './local-network';

/**
 * The browser, not the backend: Chrome's Local Network Access is not granted for this site, so every request
 * to the host is stopped before it leaves the page. Says exactly where to click instead of "install the backend".
 */
export function BlockedLanding({ permission, onRetry, onChangeHost }: {
  permission: Exclude<LocalNetworkState, 'granted' | 'unknown'>;
  onRetry: () => void;
  onChangeHost: () => void;
}) {
  const site = typeof window !== 'undefined' ? window.location.hostname : 'this site';
  const host = hostLabel().replace(' (default)', '');
  return (
    <div className="min-h-screen flex items-center justify-center p-6" data-backend-blocked={permission}>
      <div className="bg-bg-card border border-border rounded-2xl p-10 max-w-[720px] w-full">
        <h1 className="text-3xl font-semibold text-text-primary mb-3">The browser blocked {site} from reaching {host}</h1>
        <p className="text-text-secondary mb-6">
          {permission === 'prompt'
            ? 'Chrome asks before a website may talk to your own machine. Click Allow in its prompt (top left, under the address bar), then Retry.'
            : 'Chrome is set to block this website from your own machine, so no request reaches the backend. Nothing needs installing.'}
        </p>
        <ol className="mb-6 list-decimal space-y-2 pl-5 text-sm text-text-secondary">
          <li>Click the icon at the left of the address bar, then <strong className="text-text-primary">Site settings</strong>.</li>
          <li>Set <strong className="text-text-primary">Local network access</strong> to <strong className="text-text-primary">Allow</strong>.</li>
          <li>Come back and press Retry. The setting stays for this site.</li>
        </ol>
        <p className="text-text-muted text-xs mb-6 leading-relaxed">
          Or open the Studio from the backend itself, which needs no permission:{' '}
          <a className="text-accent underline" href={host.startsWith('http') ? host : `http://${host}`}>{host}</a>
        </p>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={onRetry} className={UI.btnPrimary}>Retry</button>
          <button type="button" onClick={onChangeHost} className={UI.btn}>Change host</button>
        </div>
      </div>
    </div>
  );
}
