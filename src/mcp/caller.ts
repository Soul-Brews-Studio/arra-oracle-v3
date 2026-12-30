/**
 * Who is calling a tool over /mcp, so the notes a tool writes say who wrote them (Nat 2026-12-22: "who is who").
 * A member token ("Connect my AI", src/connect/) signs as its person: `ดากานดา · member:invite:ดากานดา-911f`.
 * The master token and paired oracles leave it unset, and a tool keeps its own default (oracle_learn: 'oracle_learn').
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { memberOf } from './member-policy.ts';
import { isGuest } from './owner-tools.ts';
import { askedBy } from '@/plugins/standing.ts';

type Extra = Parameters<typeof memberOf>[0];
const store = new AsyncLocalStorage<string | undefined>();
const guests = new AsyncLocalStorage<boolean>();

/** The signature for a call: the member's display name and login, else undefined. */
export function callerOf(extra: Extra): string | undefined {
  const member = memberOf(extra);
  if (!member) return undefined;
  const raw = extra?.authInfo?.extra?.name;
  const name = typeof raw === 'string' ? raw.trim().slice(0, 80) : '';
  return name ? `${name} · member:${member.login}` : `member:${member.login}`;
}

/** Run a tool call as its caller: currentCaller() answers inside it (and in everything it awaits). */
export function withCaller<T>(extra: Extra, fn: () => T): T {
  const caller = callerOf(extra);
  const guest = isGuest(extra);
  return askedBy(() => !guest, () => guests.run(guest, () => (caller ? store.run(caller, fn) : fn())));
}

/** Is the tool call being answered a member's or a paired oracle's? Then a plugin it reaches does nothing for it that is the owner's (plugins/master-only.ts). */
export const callerIsGuest = (): boolean => guests.getStore() === true;

/** For work that outlives the call it was started in. */
export const withoutCaller = <T>(fn: () => T): T => store.run(undefined, fn);

export const currentCaller = (): string | undefined => store.getStore();
