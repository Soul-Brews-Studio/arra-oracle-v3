import { describe, expect, test } from 'bun:test';
import { digListQuery, parseDigList, parsePluginStatus } from '../../../api/dig';
import { fixtureEvidence, mockOracleEvidence, mockOracleFindings } from '../digFixture';
import { confidenceBand, digSummary, emptyOracleDigFilters, evidenceDetail, filterFindings, findingText, toggleValue } from '../digModel';

const search = (updates: Partial<typeof emptyOracleDigFilters>) =>
  filterFindings(mockOracleFindings, fixtureEvidence, { ...emptyOracleDigFilters, ...updates }).map((finding) => finding.id);

describe('filterFindings (retired searchMockOracleFindings behaviour)', () => {
  test('no filters returns every finding, newest asOf first', () => {
    expect(search({})).toEqual(['dig_mock_005', 'dig_mock_002', 'dig_mock_001', 'dig_mock_003', 'dig_mock_004']);
  });

  test('confidence bands: >=0.85 high, >=0.7 medium, else low', () => {
    expect(confidenceBand(0.85)).toBe('high');
    expect(confidenceBand(0.7)).toBe('medium');
    expect(confidenceBand(0.69)).toBe('low');
    expect(search({ confidence: 'low' })).toEqual(['dig_mock_004']);
  });

  test('evidence kind filter consults the evidence rows', () => {
    expect(search({ evidenceKinds: ['session'] })).toEqual(['dig_mock_002']);
  });

  test('free text also matches evidence paths', () => {
    expect(search({ query: 'oracle-dig-schema' })).toEqual(['dig_mock_001']);
    expect(search({ query: 'METIS' })).toEqual(['dig_mock_001']);
  });

  test('topic and date window', () => {
    expect(search({ topics: ['mcp', 'ops'] })).toEqual(['dig_mock_003', 'dig_mock_004']);
    expect(search({ since: '2026-07-10' })).toHaveLength(5);
    expect(search({ since: '2026-07-14' })).toEqual([]);
    expect(search({ until: '2026-07-01' })).toEqual([]);
  });

  test('live findings without evidence still filter by everything else', () => {
    const none = () => [];
    expect(filterFindings(mockOracleFindings, none, { ...emptyOracleDigFilters, evidenceKinds: ['github'] })).toEqual([]);
    expect(filterFindings(mockOracleFindings, none, { ...emptyOracleDigFilters, dugBy: 'digger' })).toHaveLength(1);
  });
});

describe('display helpers', () => {
  test('findingText joins the triple and skips nulls', () => {
    expect(findingText({ ...mockOracleFindings[0]!, relation: null })).toBe('oracle_dig typed provenance');
  });

  test('evidenceDetail per kind', () => {
    expect(evidenceDetail(mockOracleEvidence[0]!)).toBe('Soul-Brews-Studio/arra-oracle-v3@alpha:3');
    expect(evidenceDetail(mockOracleEvidence[3]!)).toBe('m5:arra-oracle-v3 · omx-1783774150868-dsg7ho');
  });

  test('summary and toggleValue', () => {
    expect(digSummary(mockOracleFindings, fixtureEvidence)).toEqual({ evidence: 7, high: 2 });
    expect(toggleValue(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleValue(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('dig api parsing', () => {
  test('a findings body parses; a registry 404 body does not', () => {
    expect(parseDigList({ ok: true, findings: [], total: 0, hasMore: false })).toEqual({ findings: [], total: 0, hasMore: false });
    expect(parseDigList({ success: true, data: { findings: [], total: 3 } })?.total).toBe(3);
    expect(parseDigList({ success: false, error: 'plugin not found', name: 'oracle-dig' })).toBeNull();
  });

  test('query carries only the filters the plugin route reads', () => {
    expect(digListQuery({ subject: ' x ', dugBy: 'metis' })).toBe('subject=x&dugBy=metis&limit=100');
  });

  test('plugin status comes from the registry row', () => {
    const body = { success: true, data: { plugins: [{ name: 'oracle-dig', version: '1.0.0', enabled: false, mcpTools: [{}, {}] }] } };
    expect(parsePluginStatus(body)).toEqual({ enabled: false, installed: true, detail: 'oracle-dig v1.0.0 · disabled · 2 MCP tools' });
    expect(parsePluginStatus({ success: true, data: { plugins: [] } }).installed).toBe(false);
  });
});
