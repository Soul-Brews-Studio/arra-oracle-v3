import { describe, expect, test } from 'bun:test';
import { acceptFor, exportFilename, FALLBACK_EXPORT_FORMATS, formatLabelFor, normalizeExportFormats } from '../exporting';

describe('vector export helpers', () => {
  test('filters malformed format registry entries', () => {
    expect(normalizeExportFormats({
      formats: [
        { format: 'parquet', label: 'Parquet', mimeType: 'application/vnd.apache.parquet', extension: 'parquet' },
        { format: 'csv', label: 'CSV', mimeType: 'text/csv' },
        null,
      ],
    })).toEqual([{ format: 'parquet', label: 'Parquet', mimeType: 'application/vnd.apache.parquet', extension: 'parquet' }]);
    expect(normalizeExportFormats({ formats: 'bad' })).toEqual([]);
  });

  test('wildcard accept and safe fallback filenames for custom exports', () => {
    expect(acceptFor([], 'custom')).toBe('*/*');
    expect(acceptFor([], 'csv')).toBe('text/csv');
    expect(exportFilename('  ###  ', 'custom')).toBe('collection.custom');
    expect(exportFilename('  Mixed/Name  ', 'jsonl')).toBe('Mixed-Name.jsonl');
  });

  test('uses the registry extension (v2 → .v2.json) and label', () => {
    const formats = [{ format: 'v2', label: 'V2', mimeType: 'application/json', extension: 'v2.json' }];
    expect(exportFilename('oracle_knowledge', 'v2', formats)).toBe('oracle_knowledge.v2.json');
    expect(formatLabelFor(FALLBACK_EXPORT_FORMATS, 'markdown')).toBe('Markdown');
    expect(formatLabelFor([], 'xml')).toBe('XML');
  });
});
