import type { ReactNode } from 'react';
import { useIsAdmin } from '../hooks/useIsAdmin';

/** Children only for someone who may change the store (#3388); anyone else sees `note` and the route never answers them a 403. */
export function AdminOnly({ children, note, admin: given }: { children: ReactNode; note: string; admin?: boolean }) {
  const asked = useIsAdmin();
  return (given ?? asked) ? <>{children}</> : <p data-admin-only className="text-[13px] text-text-muted mb-6">{note}</p>;
}
