import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { EmptyState, PageShell, useBase } from '@ui-oracle/shared-ui';

/**
 * Schedule is its own app. In the combined bundle (base set) it is mounted at the top-level /schedule, so jump there.
 * Standalone (this server's built-in Studio) used to hop to schedule.buildwithoracle.com, which does not resolve
 * (ERR_NAME_NOT_RESOLVED, 2026-12-05): a menu click left the site for an error page. Now it stays here and says so.
 */
export function Schedule() {
  const base = useBase();
  // Deliberate raw (non-base-prefixed) navigate: the sibling app sits at the top level, not under the studio prefix.
  const navigate = useNavigate();

  useEffect(() => {
    if (base) navigate('/schedule', { replace: true });
  }, [base, navigate]);

  return (
    <PageShell width="form">
      <EmptyState title="Schedule is not part of this server's Studio">
        It runs as its own app and is not bundled here. The schedule API is still served under /api.
      </EmptyState>
    </PageShell>
  );
}
