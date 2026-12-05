import { useState } from 'react';
import { PageShell, useNavTo } from '@ui-oracle/shared-ui';
import { useAuth } from '../contexts/AuthContext';
import { passkeyBlocker, signInWithPasskey } from '../api/passkey';

export function Login() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, checkAuth } = useAuth();
  const navigate = useNavTo();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password.trim()) return;

    setLoading(true);
    setError('');

    try {
      const result = await login(password);
      if (result.success) {
        navigate('/');
      } else {
        setError(result.error || 'Login failed');
      }
    } catch (e) {
      setError('Connection error');
    } finally {
      setLoading(false);
    }
  }

  async function handlePasskey() {
    setLoading(true);
    setError('');
    try {
      await signInWithPasskey();
      await checkAuth();
      navigate('/');
    } catch (e) {
      setError((e as Error).message || 'Passkey sign-in failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageShell width="form" className="flex min-h-[calc(100vh-60px)] items-center justify-center">
      <div className="bg-bg-card border border-border rounded-xl p-6 md:p-12 max-w-[400px] w-full text-center">
        <div className="text-4xl font-bold text-accent mb-6">Oracle</div>
        <h1 className="text-2xl font-semibold text-text-primary mb-2">Sign In</h1>
        <p className="text-text-secondary text-sm mb-8">Enter your password to access the dashboard</p>

        <form onSubmit={handleSubmit} className="text-left">
          {error && (
            <div className="bg-[rgba(239,68,68,0.1)] border border-[rgba(239,68,68,0.3)] text-[#ef4444] px-4 py-3 rounded-lg text-sm mb-5">
              {error}
            </div>
          )}

          <div className="mb-5">
            <label className="block text-text-secondary text-sm mb-2">Password</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full bg-bg-secondary border border-border text-text-primary px-4 py-3.5 rounded-lg text-base font-[inherit] outline-none focus:border-accent transition-colors duration-200 placeholder:text-text-muted"
              autoFocus
            />
          </div>

          <button
            type="submit"
            disabled={loading || !password.trim()}
            className="w-full bg-accent border-none text-white px-4 py-3 rounded-lg text-base font-medium cursor-pointer transition-colors duration-200 hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {!passkeyBlocker() && (
          <button
            type="button"
            onClick={handlePasskey}
            disabled={loading}
            className="w-full mt-3 bg-transparent border border-border text-text-primary px-4 py-3 rounded-lg text-base font-medium cursor-pointer transition-colors duration-200 hover:border-accent hover:text-accent disabled:opacity-50"
          >
            Sign in with a passkey
          </button>
        )}
      </div>
    </PageShell>
  );
}
