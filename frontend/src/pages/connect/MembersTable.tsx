import { UI, useT } from '@ui-oracle/shared-ui';
import type { ConnectMember, ConnectScope, CreatedInvite } from '../../api/connect';
import { gmt7 } from './connect-model';
import { CopyButton } from './Snippets';

export interface MembersTableProps {
  members: ConnectMember[];
  onRevoke: (id: string) => void;
  onScope: (id: string, scope: ConnectScope) => void;
}

/** Admin: every token of the space as a bordered row (login, name, scope switch, created, last used, revoke). Rows wrap, so a phone never scrolls sideways. */
export function MembersTable({ members, onRevoke, onScope }: MembersTableProps) {
  const t = useT();
  if (members.length === 0) return <p data-members-empty className="m-0 text-sm text-text-secondary">{t('connect.membersEmpty')}</p>;
  return (
    <ul data-members className="m-0 grid list-none gap-2 p-0">
      {members.map((member) => (
        <li key={member.id} data-member={member.id} data-revoked={member.revoked || undefined} className={`min-w-0 rounded-lg border border-border bg-bg-card p-3 ${member.revoked ? 'opacity-50' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="break-all font-semibold text-text-primary">{member.login}</div>
              <div className="break-words text-xs text-text-secondary">{member.name}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
                <span>{member.scope === 'write' ? t('connect.scopeWrite') : t('connect.scopeRead')}</span>
                <input type="checkbox" role="switch" data-scope-switch className={`${UI.toggle} cursor-pointer`} checked={member.scope === 'write'} disabled={member.revoked}
                  aria-label={t('connect.scopeSwitch', { login: member.login })} onChange={(event) => onScope(member.id, event.target.checked ? 'write' : 'read')} />
              </label>
              <button type="button" data-revoke={member.id} className={`${UI.btnXs} cursor-pointer`} disabled={member.revoked} onClick={() => onRevoke(member.id)}>
                {member.revoked ? t('connect.revoked') : t('connect.revoke')}
              </button>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-text-muted">
            <span>{t('connect.created')} {gmt7(member.created_at)}</span>
            <span>{t('connect.lastUsed')} {member.last_used_at ? gmt7(member.last_used_at) : t('connect.never')}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Admin: make a one-time invite link, and show it (once) with a Copy. */
export function InviteBox({ invite, link, busy, onCreate, onCopy }: { invite: CreatedInvite | null; link: string; busy: boolean; onCreate: () => void; onCopy?: (text: string) => Promise<boolean> }) {
  const t = useT();
  return (
    <div data-invite-box className="mt-4 min-w-0 rounded-lg border border-border p-3">
      <button type="button" data-invite-create className={`${UI.btn} cursor-pointer`} disabled={busy} onClick={onCreate}>{t('connect.inviteCreate')}</button>
      <p className="mb-0 mt-2 text-xs text-text-secondary">{t('connect.inviteHint')}</p>
      {invite && (
        <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
          <code data-invite-link className="min-w-0 flex-1 break-all rounded-lg border border-border px-3 py-2 font-mono text-xs text-text-primary">{link}</code>
          <CopyButton text={link} label={t('connect.copyInvite')} onCopy={onCopy} />
        </div>
      )}
    </div>
  );
}
