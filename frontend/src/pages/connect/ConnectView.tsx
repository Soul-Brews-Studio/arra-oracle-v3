import { EmptyState, PageHeader, PageShell, UI, useT } from '@ui-oracle/shared-ui';
import type { ConnectMe, ConnectMember, ConnectScope, CreatedInvite, MintedToken } from '../../api/connect';
import { gmt7, inviteLink, snippets } from './connect-model';
import { InviteBox, MembersTable } from './MembersTable';
import { TokenPanel } from './Snippets';

export interface ConnectViewProps {
  status: 'loading' | 'ready' | 'error';
  me: ConnectMe | null;
  minted: MintedToken | null;
  url: string;
  members: ConnectMember[];
  invite: CreatedInvite | null;
  /** An invite code from /connect?invite=<code>: the person types a name instead of being known. */
  inviteCode: string;
  name: string;
  busy: boolean;
  error: string;
  onName: (name: string) => void;
  onMint: () => void;
  onRevoke: (id: string) => void;
  /** Admin: let a blocked person connect to this space again (any of their token ids). */
  onUnblock: (id: string) => void;
  onScope: (id: string, scope: ConnectScope) => void;
  onInvite: () => void;
  onCopy?: (text: string) => Promise<boolean>;
}

/** Who you are, the company space, and one button. The token and its setups show once, right after the button. Drawn from props only. */
export function ConnectView(p: ConnectViewProps) {
  const t = useT();
  const me = p.me;
  const known = !!me?.identity;
  const canMint = known || (!!p.inviteCode && p.name.trim().length > 0);
  return (
    <PageShell width="reading">
      <PageHeader title={t('connect.title')} subtitle={t('connect.subtitle')} />
      {p.status === 'loading' && <div className="py-12 text-center text-text-muted">{t('common.loading')}</div>}
      {p.status === 'error' && <EmptyState title={t('connect.loadError')} />}
      {p.status === 'ready' && me && (
        <>
          <section data-identity className={`${UI.card} mb-6`}>
            <dl className="m-0 grid gap-2 text-sm">
              <div className="flex flex-wrap gap-x-3"><dt className="text-text-muted">{t('connect.you')}</dt>
                <dd className="m-0 min-w-0 break-all text-text-primary">{me.identity ? `${me.identity.name} · ${me.identity.login}` : t('connect.notIdentified')}</dd></div>
              <div className="flex flex-wrap gap-x-3"><dt className="text-text-muted">{t('connect.space')}</dt>
                <dd data-space className="m-0 font-mono text-text-primary">{me.tenant}</dd></div>
              {me.isAdmin && <div data-admin-badge className="text-xs text-accent">{t('connect.admin')}</div>}
            </dl>
            {!known && p.inviteCode && (
              <label className="mt-3 grid gap-1 text-sm text-text-secondary">
                <span>{t('connect.nameLabel')}</span>
                <input data-name className={UI.input} value={p.name} maxLength={80} placeholder={t('connect.namePlaceholder')} onChange={(event) => p.onName(event.target.value)} />
              </label>
            )}
            <div className="mt-4">
              <button type="button" data-mint className={`${UI.btnPrimary} cursor-pointer`} disabled={!canMint || p.busy} onClick={p.onMint}>{t('connect.button')}</button>
              <p className="mb-0 mt-2 text-xs text-text-secondary">{known ? t('connect.buttonHintRead') : t('connect.buttonHintOff')}</p>
            </div>
          </section>
          {p.error && <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{p.error}</p>}
          {p.minted && <TokenPanel token={p.minted.token} url={p.url} snippets={snippets(p.url, p.minted.token)} onCopy={p.onCopy} />}
          {known && <MyTokens {...p} tokens={me.tokens} />}
          {me.isAdmin && (
            <section data-admin className="mb-6 min-w-0">
              <h2 className="mb-2 mt-0 text-base font-semibold text-text-primary">{t('connect.membersTitle')}</h2>
              <p data-revoke-blocks-hint className="mb-3 mt-0 text-xs text-text-secondary">{t('connect.revokeBlocksHint')}</p>
              <MembersTable members={p.members} onRevoke={p.onRevoke} onUnblock={p.onUnblock} onScope={p.onScope} />
              <InviteBox invite={p.invite} link={p.invite ? inviteLink(p.invite.url) : ''} busy={p.busy} onCreate={p.onInvite} onCopy={p.onCopy} />
            </section>
          )}
        </>
      )}
    </PageShell>
  );
}

function MyTokens({ tokens, onRevoke }: ConnectViewProps & { tokens: ConnectMe['tokens'] }) {
  const t = useT();
  return (
    <section data-my-tokens className="mb-6 min-w-0">
      <h2 className="mb-2 mt-0 text-base font-semibold text-text-primary">{t('connect.myTokens')}</h2>
      {tokens.length === 0 && <p className="m-0 text-sm text-text-secondary">{t('connect.noTokens')}</p>}
      <ul className="m-0 grid list-none gap-2 p-0">
        {tokens.map((token) => (
          <li key={token.id} data-my-token={token.id} className={`flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg-card p-3 text-xs ${token.revoked ? 'opacity-50' : ''}`}>
            <span className="min-w-0 font-mono text-text-secondary">
              {token.scope === 'write' ? t('connect.scopeWrite') : t('connect.scopeRead')} · {t('connect.created')} {gmt7(token.created_at)} · {t('connect.lastUsed')} {token.last_used_at ? gmt7(token.last_used_at) : t('connect.never')}
            </span>
            <button type="button" data-revoke-own={token.id} className={`${UI.btnXs} cursor-pointer`} disabled={token.revoked} onClick={() => onRevoke(token.id)}>
              {token.revoked ? t('connect.revoked') : t('connect.revoke')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
