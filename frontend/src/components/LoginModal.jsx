import React, { useState } from 'react';
import { Cloud, Lock, User } from 'lucide-react';
import { apiFetch, setToken } from '../api';

export default function LoginModal({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login' ? { username, password } : { username, password, displayName };
      const data = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function quickLogin(u, p) {
    setUsername(u);
    setPassword(p);
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: u, password: p }),
      });
      setToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container" style={{ maxWidth: 480, paddingTop: 56 }}>
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <span className="brand-badge">
            <Cloud size={18} />
          </span>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>NimbusLab IaaS Console</h2>
            <p className="muted" style={{ margin: 0 }}>
              ABES Computer Centre · Simulated Cloud Provider
            </p>
          </div>
        </div>

        {error && <div className="alert-error">{error}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          <div>
            <label className="muted" htmlFor="login-user">
              <User size={13} /> Username
            </label>
            <input
              id="login-user"
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="muted" htmlFor="login-display">
                Team / Lab Name
              </label>
              <input
                id="login-display"
                className="input"
                placeholder="e.g. CSE Section 2 Lab"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
          )}

          <div>
            <label className="muted" htmlFor="login-pass">
              <Lock size={13} /> Password
            </label>
            <input
              id="login-pass"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button className="btn" type="submit" disabled={loading}>
            {loading
              ? 'Authenticating...'
              : mode === 'login'
              ? 'Sign in to Console'
              : 'Create Tenant Account'}
          </button>
        </form>

        <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          >
            {mode === 'login' ? 'Register new tenant' : 'Back to login'}
          </button>
          <span className="muted" style={{ fontSize: '0.78rem' }}>
            Tenant isolation enforced
          </span>
        </div>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '18px 0' }} />

        <div className="muted" style={{ marginBottom: 8, fontWeight: 600 }}>
          Quick Demo Sign-In (for Evaluators):
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => quickLogin('admin', 'admin123')}
            disabled={loading}
          >
            Admin (Sees All)
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => quickLogin('cs-lab-a', 'tenant123')}
            disabled={loading}
          >
            Tenant: cs-lab-a
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => quickLogin('project-alpha', 'tenant123')}
            disabled={loading}
          >
            Tenant: project-alpha
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => quickLogin('aiml-batch', 'tenant123')}
            disabled={loading}
          >
            Tenant: aiml-batch
          </button>
        </div>
      </div>
    </div>
  );
}
