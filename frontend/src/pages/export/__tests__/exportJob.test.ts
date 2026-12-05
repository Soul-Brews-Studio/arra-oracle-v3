import { describe, expect, test } from 'bun:test';
import { apiPathUrl, applyPatch, IDLE_PROGRESS, progressPatch, resolveDownloadLink, statusText } from '../exportJob';

describe('export job', () => {
  test('api paths resolve against same-origin and remote API bases', () => {
    expect(apiPathUrl('/api', '/api/v1/export/app/download/j1')).toBe('/api/v1/export/app/download/j1');
    expect(apiPathUrl('https://mba.wg:47778/api', '/api/v1/x')).toBe('https://mba.wg:47778/api/v1/x');
    expect(apiPathUrl('/api', 'https://elsewhere/file')).toBe('https://elsewhere/file');
  });

  test('download link from a jobId alone, with a format-based filename', () => {
    expect(resolveDownloadLink('/api', { jobId: 'job 1' }, 'oracle_documents', 'json')).toEqual({
      url: '/api/v1/export/app/download/job%201', filename: 'oracle_documents.json',
    });
    expect(resolveDownloadLink('/api', { jobId: 'j' }, 'oracle_documents', 'csv')?.filename).toBe('oracle_documents.csv');
    expect(resolveDownloadLink('/api', {}, 'x', 'json')).toBeNull();
  });

  test('download link from the live enveloped local run response', () => {
    const live = { success: true, data: { jobId: 'aec3', filename: 'settings-aec3.json', status: 'completed', progress: 100, downloadUrl: '/api/v1/export/app/download/aec3', sizeBytes: 175 } };
    expect(resolveDownloadLink('http://h:47790/api', live, 'settings', 'json')).toEqual({
      url: 'http://h:47790/api/v1/export/app/download/aec3', filename: 'settings-aec3.json',
    });
    expect(progressPatch(live)).toMatchObject({ status: 'done', jobId: 'aec3', progress: 100, fileSizeEstimate: 175 });
  });

  test('Oracle v2 run response: job + artifact', () => {
    const v2 = {
      job: { id: 'job-v2', status: 'completed' },
      artifact: { downloadUrl: '/api/v1/export/history/job-v2/download', filename: 'docs.md', sizeBytes: 12 },
    };
    expect(resolveDownloadLink('/api', v2, 'oracle_documents', 'markdown'))
      .toEqual({ url: '/api/v1/export/history/job-v2/download', filename: 'docs.md' });
    expect(progressPatch(v2)).toMatchObject({ jobId: 'job-v2', status: 'done', filename: 'docs.md', fileSizeEstimate: 12 });
  });

  test('progress fractions become percents; failed maps to error', () => {
    expect(progressPatch({ status: 'running', progress: 0.25 }).progress).toBe(25);
    expect(progressPatch({ state: 'failed', error: 'boom' })).toMatchObject({ status: 'error', error: 'boom' });
  });

  test('applyPatch keeps known fields when an SSE event omits them', () => {
    const cur = { ...IDLE_PROGRESS, status: 'running' as const, jobId: 'j1', filename: 'a.json' };
    const next = applyPatch(cur, progressPatch({ progress: 50 }));
    expect(next).toMatchObject({ jobId: 'j1', filename: 'a.json', progress: 50, status: 'running' });
    expect(statusText(next)).toBe('Exporting 50%');
  });
});
