import { describe, expect, test } from 'bun:test';
import { embedderSummary, embedderView, validateEmbedderForm } from '../embedders';

const row = { name: 'gpu', endpoint: 'http://127.0.0.1:11445', enabled: true };

describe('embedder view-model', () => {
  test('an untested service says so, and shows dashes for what it does not know', () => {
    expect(embedderView(row)).toMatchObject({ status: 'Not tested', tone: 'muted', model: '—', dimension: '—', latency: '—' });
  });

  test('a service that embedded reads Up, with its dimension, latency and model', () => {
    const view = embedderView({ ...row, model: 'bge-m3' }, { embedOk: true, reachable: true, dimension: 1024, latencyMs: 31, models: ['bge-m3'] });
    expect(view).toMatchObject({ status: 'Up', tone: 'ok', model: 'bge-m3', dimension: '1024', latency: '31 ms' });
  });

  test('model falls back to the first one /info listed; reachable without embedding is Degraded; nothing is Down with the reason', () => {
    expect(embedderView(row, { embedOk: true, models: ['gemma'] }).model).toBe('gemma');
    expect(embedderView(row, { reachable: true, embedOk: false, error: 'HTTP 500' })).toMatchObject({ status: 'Degraded', tone: 'warn', detail: 'HTTP 500' });
    expect(embedderView(row, { reachable: false, error: 'refused' })).toMatchObject({ status: 'Down', tone: 'err', detail: 'refused' });
  });

  test('a disabled service reads Disabled whatever the test said', () => {
    expect(embedderView({ ...row, enabled: false }, { embedOk: true })).toMatchObject({ status: 'Disabled', tone: 'muted' });
  });

  test('summary counts the services that are up', () => {
    expect(embedderSummary([])).toBe('No embedding services registered.');
    const views = [embedderView(row, { embedOk: true }), embedderView({ ...row, name: 'b' })];
    expect(embedderSummary(views)).toBe('2 services, 1 up.');
    expect(embedderSummary(views.slice(0, 1))).toBe('1 service, 1 up.');
  });
});

describe('register form check', () => {
  test('accepts a plain name and http(s) endpoint', () => {
    expect(validateEmbedderForm('embed:ane', 'http://127.0.0.1:11445')).toBeNull();
    expect(validateEmbedderForm('gpu', 'https://embed.example.com/v1')).toBeNull();
  });

  test('refuses a bad name, a non-http endpoint, credentials and a query string', () => {
    expect(validateEmbedderForm('', 'http://h')).toContain('Name');
    expect(validateEmbedderForm('a b', 'http://h')).toContain('Name');
    expect(validateEmbedderForm('ok', 'ftp://h')).toContain('http(s)');
    expect(validateEmbedderForm('ok', 'nonsense')).toContain('http(s)');
    expect(validateEmbedderForm('ok', 'http://u:p@h')).toContain('credentials');
    expect(validateEmbedderForm('ok', 'http://h/?key=1')).toContain('query');
  });
});
