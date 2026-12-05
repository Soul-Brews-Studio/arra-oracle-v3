// Oracle Dig fixture (ported from the retired oracleDigMock.ts). Backs the page's "Fixture" view and
// stands in when GET /api/plugins/oracle-dig does not answer with findings.
import type { DigEvidence, DigFinding } from '../../api/dig';

const at = (value: string) => Date.parse(value);

export const mockOracleFindings: DigFinding[] = [
  {
    id: 'dig_mock_001', tenantId: 'default', subject: 'oracle_dig', relation: 'stores', object: 'typed provenance',
    dugBy: 'metis', asOfTs: at('2026-07-12T02:10:00.000Z'), asOfCommit: 'c8ae41ff', confidence: 0.94,
    topic: 'schema', frictionScore: 0.18, commissionedBy: 'm5:arra-oracle-v3', iterations: 2,
    createdAt: at('2026-07-12T02:12:00.000Z'), updatedAt: at('2026-07-12T02:20:00.000Z'),
  },
  {
    id: 'dig_mock_002', tenantId: 'default', subject: 'Fleet Log console', relation: 'mirrors', object: 'mock-first API contract',
    dugBy: 'frontend', asOfTs: at('2026-07-12T03:05:00.000Z'), asOfCommit: 'f0b3f169', confidence: 0.88,
    topic: 'frontend', frictionScore: 0.24, commissionedBy: 'claude48', iterations: 1,
    createdAt: at('2026-07-12T03:06:00.000Z'), updatedAt: at('2026-07-12T03:08:00.000Z'),
  },
  {
    id: 'dig_mock_003', tenantId: 'default', subject: 'oracle_trace', relation: 'remains separate from', object: 'oracle_dig',
    dugBy: 'oracle', asOfTs: at('2026-07-12T01:30:00.000Z'), asOfCommit: 'alpha', confidence: 0.79,
    topic: 'mcp', frictionScore: 0.42, commissionedBy: 'schema-review', iterations: 3,
    createdAt: at('2026-07-12T01:33:00.000Z'), updatedAt: at('2026-07-12T01:40:00.000Z'),
  },
  {
    id: 'dig_mock_004', tenantId: 'default', subject: 'silent maw agents', relation: 'need', object: 'phase-5 git-log ingestion evidence',
    dugBy: 'digger', asOfTs: at('2026-07-11T22:37:29.000Z'), asOfCommit: null, confidence: 0.63,
    topic: 'ops', frictionScore: 0.61, commissionedBy: 'ops-room', iterations: 1,
    createdAt: at('2026-07-11T22:38:00.000Z'), updatedAt: at('2026-07-11T22:45:00.000Z'),
  },
  {
    id: 'dig_mock_005', tenantId: 'default', subject: 'fleet_messages', relation: 'connects to', object: 'oracle_dig evidence browse',
    dugBy: 'm5:arra-oracle-v3', asOfTs: at('2026-07-12T04:00:00.000Z'), asOfCommit: 'alpha', confidence: 0.72,
    topic: 'fleet-log', frictionScore: 0.31, commissionedBy: 'phase5', iterations: 1,
    createdAt: at('2026-07-12T04:02:00.000Z'), updatedAt: at('2026-07-12T04:04:00.000Z'),
  },
];

export const mockOracleEvidence: DigEvidence[] = [
  { id: 1, findingId: 'dig_mock_001', tenantId: 'default', kind: 'github', githubOwner: 'Soul-Brews-Studio', githubRepo: 'arra-oracle-v3', githubPath: 'src/db/oracle-dig-schema.ts', githubRef: 'alpha', githubLine: 3, sessionId: null, sessionOracle: null, oracleMsgFrom: null, oracleMsgAt: null, webUrl: null, webFetchedAt: null, commit: 'c8ae41ff', createdAt: at('2026-07-12T02:12:30.000Z') },
  { id: 2, findingId: 'dig_mock_001', tenantId: 'default', kind: 'web', githubOwner: null, githubRepo: null, githubPath: null, githubRef: null, githubLine: null, sessionId: null, sessionOracle: null, oracleMsgFrom: null, oracleMsgAt: null, webUrl: 'https://github.com/Soul-Brews-Studio/arra-oracle-v3/issues/2770', webFetchedAt: at('2026-07-12T02:13:00.000Z'), commit: null, createdAt: at('2026-07-12T02:13:00.000Z') },
  { id: 3, findingId: 'dig_mock_002', tenantId: 'default', kind: 'github', githubOwner: 'Soul-Brews-Studio', githubRepo: 'arra-oracle-v3', githubPath: 'frontend/src/pages/FleetLogPage.tsx', githubRef: 'feat/2765-fleet-log-console', githubLine: 1, sessionId: null, sessionOracle: null, oracleMsgFrom: null, oracleMsgAt: null, webUrl: null, webFetchedAt: null, commit: 'f0b3f169', createdAt: at('2026-07-12T03:07:00.000Z') },
  { id: 4, findingId: 'dig_mock_002', tenantId: 'default', kind: 'session', githubOwner: null, githubRepo: null, githubPath: null, githubRef: null, githubLine: null, sessionId: 'omx-1783774150868-dsg7ho', sessionOracle: 'm5:arra-oracle-v3', oracleMsgFrom: null, oracleMsgAt: null, webUrl: null, webFetchedAt: null, commit: null, createdAt: at('2026-07-12T03:08:00.000Z') },
  { id: 5, findingId: 'dig_mock_003', tenantId: 'default', kind: 'github', githubOwner: 'Soul-Brews-Studio', githubRepo: 'arra-oracle-v3', githubPath: 'docs/decisions/oracle-dig-provenance-schema.md', githubRef: 'alpha', githubLine: 26, sessionId: null, sessionOracle: null, oracleMsgFrom: null, oracleMsgAt: null, webUrl: null, webFetchedAt: null, commit: 'alpha', createdAt: at('2026-07-12T01:35:00.000Z') },
  { id: 6, findingId: 'dig_mock_004', tenantId: 'default', kind: 'oracle-msg', githubOwner: null, githubRepo: null, githubPath: null, githubRef: null, githubLine: null, sessionId: null, sessionOracle: null, oracleMsgFrom: 'discord:ops-room', oracleMsgAt: at('2026-07-11T22:37:29.000Z'), webUrl: null, webFetchedAt: null, commit: null, createdAt: at('2026-07-11T22:38:00.000Z') },
  { id: 7, findingId: 'dig_mock_005', tenantId: 'default', kind: 'github', githubOwner: 'Soul-Brews-Studio', githubRepo: 'arra-oracle-v3', githubPath: 'frontend/src/pages/fleetLogMock.ts', githubRef: 'alpha', githubLine: 1, sessionId: null, sessionOracle: null, oracleMsgFrom: null, oracleMsgAt: null, webUrl: null, webFetchedAt: null, commit: 'alpha', createdAt: at('2026-07-12T04:03:00.000Z') },
];

export function fixtureEvidence(findingId: string): DigEvidence[] {
  return mockOracleEvidence.filter((item) => item.findingId === findingId);
}
