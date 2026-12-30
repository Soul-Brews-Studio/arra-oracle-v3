import type { ReactNode } from 'react';
import { getTenant } from '@ui-oracle/shared-ui';
import { AdminOnly } from './AdminOnly';
import { canEditOwnSettings, useIsAdmin } from '../hooks/useIsAdmin';

/** The password and auth cards: an admin, or anyone in a named space (the server lets a named space keep its own, #3388). The default space needs an admin. */
export function OwnSettingsOnly({ children, note }: { children: ReactNode; note: string }) {
  return <AdminOnly admin={canEditOwnSettings(useIsAdmin(), getTenant())} note={note}>{children}</AdminOnly>;
}
