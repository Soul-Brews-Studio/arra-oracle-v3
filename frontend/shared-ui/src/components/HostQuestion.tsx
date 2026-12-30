import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { activeOrigin, answerHost, askedHost, mayRunScriptFrom, noticeSeen, removedValues, storageRefused, wasLinkRefused } from '../host';
import { useT } from '../i18n';
import { SPACE, TENANT } from '../server-keys';
import { UI } from '../ui-classes';
import { Frame } from './AppDialog';
import { armedAfter } from './armed-after';

/** One thing to know, with OK: focused when it shows, also when it follows another one. */
function Note({ title, body, children, onSeen }: { title: string; body?: string; children?: ReactNode; onSeen: () => void }) {
  const t = useT();
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => { ok.current?.focus(); }, []);
  return (
    <Frame title={title} body={body} onCancel={onSeen}>
      {children}
      <div className="mt-5 flex justify-end"><button ref={ok} type="button" onClick={onSeen} className={UI.btnPrimary}>{t('common.ok')}</button></div>
    </Frame>
  );
}

/**
 * Studio asks before it talks to another server. Staying is the default (focus, Escape, a click beside the box); only a
 * click on the other button changes the server, and that button works a moment after the question is on screen and in
 * front, so a click meant for something else does not land on it. What Studio no longer keeps in this browser
 * (server-keys.ts) is said here too, with the question or by itself, and so is a storage that refused.
 */
export function HostQuestion() {
  const t = useT();
  const [host, setHost] = useState(askedHost);
  const [refused, setRefused] = useState(wasLinkRefused);
  const [removed, setRemoved] = useState(removedValues);
  const [blocked, setBlocked] = useState(storageRefused);
  const [notSaved, setNotSaved] = useState(false);
  const [armed, setArmed] = useState(false);
  const guard = useRef<ReturnType<typeof armedAfter> | null>(null);
  const stay = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!host) return;
    stay.current?.focus();
    guard.current = armedAfter(setArmed);
    return () => guard.current?.stop();
  }, [host]);
  const told = useCallback(() => { noticeSeen(); setRemoved([]); }, []);
  const no = useCallback(() => { answerHost(false); told(); setNotSaved(false); setHost(askedHost()); }, [told]);
  const yes = () => {
    if (!guard.current?.ready()) return;
    if (answerHost(true)) noticeSeen(); else setNotSaved(true);
  };
  const gone = t('host.removed', { items: removed.map((name) => (name === SPACE ? t('host.removedSpace') : name === TENANT ? t('host.removedTenant') : t('host.removedToken'))).join(', ') });
  if (!host) {
    if (refused) return <Note key="refused" title={t('host.refusedTitle')} body={t('host.refusedBody')} onSeen={() => setRefused(false)} />;
    if (blocked) return <Note key="blocked" title={t('host.blockedTitle')} body={t('host.blocked')} onSeen={() => setBlocked(false)} />;
    if (removed.length) return <Note key="removed" title={t('host.removedTitle')} onSeen={told}><p data-removed className="mt-2 text-sm leading-6 text-text-secondary">{gone}</p></Note>;
    return null;
  }
  return (
    <Frame title={t('host.askTitle')} body={t('host.askBody')} onCancel={no}>
      <p data-asked-host className="mt-3 max-h-36 overflow-y-auto break-all rounded-md border border-border bg-bg-elevated px-3 py-2 font-mono text-sm text-text-primary">{host}</p>
      <p className="mt-3 text-sm leading-6 text-text-secondary">{t(mayRunScriptFrom(host) ? 'host.askScript' : 'host.askNoScript')}</p>
      {removed.length > 0 && <p data-removed className="mt-2 text-sm leading-6 text-text-secondary">{gone}</p>}
      {notSaved && <p role="alert" className="mt-2 text-sm leading-6 text-danger-ink">{t('host.notSaved')}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" disabled={!armed} style={armed ? undefined : { pointerEvents: 'none' }} onClick={yes} className={UI.btn}>{t('host.askYes')}</button>
        <button ref={stay} type="button" onClick={no} title={activeOrigin} className={`${UI.btnPrimary} max-w-full`}><span className="min-w-0 truncate">{t('host.askNo', { host: activeOrigin })}</span></button>
      </div>
    </Frame>
  );
}
