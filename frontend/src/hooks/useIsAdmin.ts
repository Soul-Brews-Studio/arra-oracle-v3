import { useEffect, useState } from 'react';
import { connectClient, type ConnectMe } from '../api/connect';

/**
 * Can this page change the store (install plugins, edit settings)? Only `storeAdmin` from /api/connect/me counts: the server
 * computes it as "would a write from this page pass". On a Studio served from another origin a login does not count, and `storeAdmin` is false.
 */
export const canAdmin = (me: Pick<ConnectMe, 'storeAdmin'> | null | undefined): boolean => !!me && me.storeAdmin === true;

/**
 * May this caller change the password and auth switch of the space it is in? An admin always; anyone else only in a named space (the server
 * lets a named space keep its own, the default space is the owner's). `*` (all spaces) is no named space: Studio sends no tenant header on a
 * write from there, so the server reads it as the default space.
 */
export const canEditOwnSettings = (admin: boolean, tenant: string | null | undefined): boolean => admin || (!!tenant && tenant !== 'default' && tenant !== '*');

let known: Promise<boolean> | null = null;
/** Asked once per page load. A failed answer is "not admin", so a button stays hidden rather than failing with a 403; it is not remembered. */
export function loadIsAdmin(client: Pick<typeof connectClient, 'me'> = connectClient): Promise<boolean> {
  known ??= client.me().then(canAdmin, () => { known = null; return false; });
  return known;
}
export function resetIsAdmin(): void { known = null; }

export function useIsAdmin(): boolean {
  const [admin, setAdmin] = useState(false);
  useEffect(() => { let live = true; void loadIsAdmin().then((v) => { if (live) setAdmin(v); }); return () => { live = false; }; }, []);
  return admin;
}
