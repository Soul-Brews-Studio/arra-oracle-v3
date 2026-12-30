import { describe, expect, test } from 'bun:test';
import {
  applyProfileDefaults,
  applyProfileDefaultsToProcessEnv,
  resolveArraEnv,
  resolveConfigProfile,
} from '@/config/profiles.ts';
import { validateEnv } from '@/config/validate.ts';

describe('environment config profiles', () => {
  test('defaults to development with verbose logging', () => {
    const env = applyProfileDefaults({ HOME: '/tmp/arra-home' });
    const profile = resolveConfigProfile(env);

    expect(resolveArraEnv(env)).toBe('development');
    expect(env.DEBUG).toBe('1');
    expect(profile.verboseLogging).toBe(true);
  });

  test('production turns verbose logging and hot reload off', () => {
    const result = validateEnv({ env: { HOME: '/tmp/arra-home', ARRA_ENV: 'production' }, emitOptionalWarnings: false });

    expect(result.profile.env).toBe('production');
    expect(result.profile.verboseLogging).toBe(false);
    expect(result.env.ORACLE_GATEWAY_HOT_RELOAD).toBe('0');
  });

  test('explicit environment overrides profile defaults', () => {
    const profile = resolveConfigProfile({
      HOME: '/tmp/arra-home',
      ARRA_ENV: 'production',
      ARRA_VERBOSE_LOGGING: '1',
    });

    expect(profile.verboseLogging).toBe(true);
  });

  test('process env defaults fill blanks without overwriting explicit values', () => {
    const env = {
      HOME: '/tmp/arra-home',
      ARRA_ENV: 'staging',
      DEBUG: '1',
      ARRA_VERBOSE_LOGGING: ' ',
    } as NodeJS.ProcessEnv;
    const merged = applyProfileDefaultsToProcessEnv(env);

    expect(env.DEBUG).toBe('1');
    expect(env.ARRA_VERBOSE_LOGGING).toBe('0');
    expect(env.ORACLE_GATEWAY_HOT_RELOAD).toBe('1');
    expect(merged.ARRA_ENV).toBe('staging');
  });

  test('profile booleans accept padded truthy values', () => {
    const profile = resolveConfigProfile({
      HOME: '/tmp/arra-home',
      ARRA_ENV: 'production',
      ARRA_VERBOSE_LOGGING: ' yes ',
    });

    expect(profile.verboseLogging).toBe(true);
  });

  test('validation rejects unknown ARRA_ENV values clearly', () => {
    expect(() => validateEnv({ env: { HOME: '/tmp/arra-home', ARRA_ENV: 'qa' }, emitOptionalWarnings: false }))
      .toThrow(/ARRA_ENV must be one of development, staging, production/);
  });
});
