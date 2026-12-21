// The sidecar trusts whoever reaches it, so it binds loopback unless VECTOR_HOST says otherwise (#3383).
import { expect, test } from 'bun:test';
import { sidecarHostname } from '@/vector/sidecar-host.ts';

test('the default is loopback', () => expect(sidecarHostname({})).toBe('127.0.0.1'));
test('a blank override is still loopback', () => expect(sidecarHostname({ VECTOR_HOST: '  ' })).toBe('127.0.0.1'));
test('VECTOR_HOST overrides it', () => expect(sidecarHostname({ VECTOR_HOST: '0.0.0.0' })).toBe('0.0.0.0'));
