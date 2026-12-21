import { PageShell, PageHeader } from '@ui-oracle/shared-ui';
import { ActivityBody } from '../components/activity/ActivityBody';

/** /activity: the Activity content under its own title. The Advanced home (/) draws the same ActivityBody. */
export function Activity() {
  return (
    <PageShell width="wide">
      <PageHeader title="Activity" subtitle="Search logs and learning history" />
      <ActivityBody />
    </PageShell>
  );
}
