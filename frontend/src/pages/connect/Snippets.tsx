import { useState } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import { copyText, type Snippet } from './connect-model';

/** A copy button that says so for a moment. `onCopy` is the clipboard (a test passes its own). */
export function CopyButton({ text, label, onCopy = copyText }: { text: string; label: string; onCopy?: (text: string) => Promise<boolean> }) {
  const t = useT();
  const [done, setDone] = useState(false);
  return (
    <button type="button" data-copy className={`${UI.btnXs} cursor-pointer`} aria-label={label}
      onClick={() => { void onCopy(text).then((ok) => { setDone(ok); if (ok) setTimeout(() => setDone(false), 1500); }); }}>
      {done ? t('connect.copied') : t('connect.copy')}
    </button>
  );
}

const TITLES = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', desktop: 'Claude Desktop' } as const;

/** The token, then the four setups: each in a bordered block that wraps (no sideways scroll on a phone), each with its own Copy. */
export function TokenPanel({ token, url, snippets, onCopy }: { token: string; url: string; snippets: Snippet[]; onCopy?: (text: string) => Promise<boolean> }) {
  const t = useT();
  return (
    <section data-token-panel className="mb-6 min-w-0 rounded-xl border border-border bg-bg-card p-4">
      <h2 className="m-0 text-base font-semibold text-text-primary">{t('connect.tokenTitle')}</h2>
      <p role="status" className="mb-3 mt-1 text-sm text-text-secondary">{t('connect.tokenOnce')}</p>
      <div className="mb-4 flex min-w-0 flex-wrap items-center gap-2">
        <code data-token className="min-w-0 flex-1 break-all rounded-lg border border-border px-3 py-2 font-mono text-xs text-text-primary">{token}</code>
        <CopyButton text={token} label={t('connect.copyToken')} onCopy={onCopy} />
      </div>
      <p className="mb-3 mt-0 break-all font-mono text-xs text-text-secondary">{url}</p>
      {snippets.map((snippet) => (
        <div key={snippet.key} data-snippet={snippet.key} className="mb-3 min-w-0 rounded-lg border border-border p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="m-0 text-sm font-semibold text-text-primary">{TITLES[snippet.key]}</h3>
            <CopyButton text={snippet.text} label={t('connect.copySnippet', { app: TITLES[snippet.key] })} onCopy={onCopy} />
          </div>
          <pre className="m-0 whitespace-pre-wrap break-all font-mono text-xs leading-5 text-text-secondary">{snippet.text}</pre>
        </div>
      ))}
    </section>
  );
}
