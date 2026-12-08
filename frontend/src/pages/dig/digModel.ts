// Pure filtering + display helpers for Oracle Dig (ported from the retired OracleDigPage/oracleDigMock).
import type { DigEvidence, DigEvidenceKind, DigFinding } from '../../api/dig';

export const EVIDENCE_KINDS = ['github', 'session', 'oracle-msg', 'web'] as const satisfies readonly DigEvidenceKind[];
export const FINDING_TOPICS = ['schema', 'frontend', 'fleet-log', 'mcp', 'ops'] as const;
export const CONFIDENCE_OPTIONS = ['all', 'high', 'medium', 'low'] as const;
export type ConfidenceFilter = typeof CONFIDENCE_OPTIONS[number];
export type ConfidenceBand = Exclude<ConfidenceFilter, 'all'>;

export interface OracleDigFilters {
  query: string;
  topics: string[];
  evidenceKinds: DigEvidenceKind[];
  confidence: ConfidenceFilter;
  dugBy: string;
  since: string;
  until: string;
}

export const emptyOracleDigFilters: OracleDigFilters = { query: '', topics: [], evidenceKinds: [], confidence: 'all', dugBy: '', since: '', until: '' };

export type EvidenceLookup = (findingId: string) => DigEvidence[];

export function confidenceBand(value: number): ConfidenceBand {
  if (value >= 0.85) return 'high';
  if (value >= 0.7) return 'medium';
  return 'low';
}

export function formatDigTime(value: number | null): string {
  return value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'not recorded';
}

export function findingText(finding: DigFinding): string {
  return [finding.subject, finding.relation, finding.object].filter(Boolean).join(' ');
}

export function toggleValue<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function includes(value: string | null | undefined, query: string): boolean {
  return value?.toLowerCase().includes(query.toLowerCase()) ?? false;
}

function inWindow(ts: number, since: string, until: string): boolean {
  if (since && ts < new Date(`${since}T00:00:00`).getTime()) return false;
  if (until && ts > new Date(`${until}T23:59:59.999`).getTime()) return false;
  return true;
}

function evidenceMatches(evidence: DigEvidence[], query: string): boolean {
  return evidence.some((item) => [item.githubPath, item.sessionId, item.oracleMsgFrom, item.webUrl].some((value) => includes(value, query)));
}

/**
 * Apply every filter the retired page offered. The plugin's list route only filters by
 * subject/topic/dugBy, so confidence, evidence kind, free text and the date window run here.
 */
export function filterFindings(findings: DigFinding[], evidenceFor: EvidenceLookup, filters: OracleDigFilters): DigFinding[] {
  const q = filters.query.trim();
  const dugBy = filters.dugBy.trim();
  return findings
    .filter((finding) => !filters.topics.length || filters.topics.includes(finding.topic ?? ''))
    .filter((finding) => filters.confidence === 'all' || confidenceBand(finding.confidence) === filters.confidence)
    .filter((finding) => !dugBy || includes(finding.dugBy, dugBy))
    .filter((finding) => inWindow(finding.asOfTs, filters.since, filters.until))
    .filter((finding) => !filters.evidenceKinds.length || evidenceFor(finding.id).some((item) => filters.evidenceKinds.includes(item.kind)))
    .filter((finding) => !q
      || [finding.subject, finding.relation, finding.object, finding.topic, finding.dugBy].some((value) => includes(value, q))
      || evidenceMatches(evidenceFor(finding.id), q))
    .sort((left, right) => right.asOfTs - left.asOfTs);
}

export function evidenceLabel(item: DigEvidence): string {
  return item.githubPath ?? item.sessionId ?? item.oracleMsgFrom ?? item.webUrl ?? 'typed evidence';
}

export function evidenceDetail(item: DigEvidence): string {
  if (item.kind === 'github') return `${item.githubOwner}/${item.githubRepo}@${item.githubRef}:${item.githubLine ?? 'path'}`;
  if (item.kind === 'session') return `${item.sessionOracle} · ${item.sessionId}`;
  if (item.kind === 'oracle-msg') return `${item.oracleMsgFrom} · ${formatDigTime(item.oracleMsgAt)}`;
  return `${item.webUrl} · fetched ${formatDigTime(item.webFetchedAt)}`;
}

export function digSummary(findings: DigFinding[], evidenceFor: EvidenceLookup): { evidence: number; high: number } {
  return {
    evidence: findings.reduce((count, finding) => count + evidenceFor(finding.id).length, 0),
    high: findings.filter((finding) => confidenceBand(finding.confidence) === 'high').length,
  };
}
