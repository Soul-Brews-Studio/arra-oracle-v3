// What the Traces page computes from the API's rows, apart from drawing them.
import type { TraceSummary } from '../../api/traces';

export const TRACE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'raw', label: 'Raw' },
  { key: 'reviewed', label: 'Reviewed' },
  { key: 'distilled', label: 'Distilled' },
];

// Group traces by date
export function groupByDate(traces: TraceSummary[]): Record<string, TraceSummary[]> {
  return traces.reduce((acc, t) => {
    const date = new Date(t.createdAt).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    if (!acc[date]) acc[date] = [];
    acc[date].push(t);
    return acc;
  }, {} as Record<string, TraceSummary[]>);
}

export function getDigPointsPreview(t: TraceSummary) {
  const parts: string[] = [];
  if (t.fileCount > 0) parts.push(`${t.fileCount} files`);
  if (t.commitCount > 0) parts.push(`${t.commitCount} commits`);
  if (t.issueCount > 0) parts.push(`${t.issueCount} issues`);
  return parts.length > 0 ? parts.join(' · ') : 'no dig points';
}
