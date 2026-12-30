// "Connect my AI" (Nat 2026-12-21): the page says who you are, the company space, and has the one button.
import { expect, test } from 'bun:test';
import { drawConnect, me } from './kit';

test('an identified person: name and login, the space, the button, the read-only hint', () => {
  const markup = drawConnect({ me: me({ tenant: 'acme' }) });
  expect(markup).toContain('Connect my AI');
  expect(markup).toContain('Ann Lee · ann@acme.test');
  expect(markup).toMatch(/data-space[^>]*>acme</);
  expect(markup).toMatch(/data-mint[^>]*>Connect my AI</);
  expect(markup).not.toMatch(/data-mint[^>]*disabled/);
  expect(markup).toContain('read-only');
});

test('someone nobody can identify is told to ask an admin for an invite link, and the button is off', () => {
  const markup = drawConnect({ me: me({ identity: null }) });
  expect(markup).toContain('Not identified: ask an admin for an invite link.');
  expect(markup).toMatch(/data-mint[^>]*disabled/);
  expect(markup).not.toContain('data-name');
});

test('with an invite link the person types a name, and the button is on once there is one', () => {
  const anon = { me: me({ identity: null }), inviteCode: 'arra_i_x' };
  expect(drawConnect(anon)).toContain('data-name');
  expect(drawConnect(anon)).toMatch(/data-mint[^>]*disabled/);
  expect(drawConnect({ ...anon, name: 'Zed' })).not.toMatch(/data-mint[^>]*disabled/);
});

test('loading, a failed load, and a server error shown on the page', () => {
  expect(drawConnect({ status: 'loading', me: null })).toContain('Loading');
  expect(drawConnect({ status: 'error', me: null })).toContain('This page could not be loaded.');
  expect(drawConnect({ error: 'This invite link is not valid' })).toMatch(/role="alert"[^>]*>This invite link is not valid</);
});

test('the Thai catalog has the page', async () => {
  const { setLocale } = await import('@ui-oracle/shared-ui');
  setLocale('th');
  try {
    const markup = drawConnect();
    expect(markup).toContain('เชื่อมต่อ AI ของฉัน');
    expect(markup).toContain('พื้นที่ของบริษัท');
  } finally { setLocale('en'); }
});
