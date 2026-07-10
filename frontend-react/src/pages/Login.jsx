import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const Login = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await login(username, password);
      navigate('/dashboard');
    } catch (err) {
      setError('Invalid credentials. Please check your username and password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-brand">
        <h1>AI Customer Support Assistant</h1>
        <p>
          Help your support team draft accurate, guideline-compliant responses
          using retrieval-augmented generation.
        </p>
        <div className="auth-brand-features">
          <div className="auth-brand-feature">
            <span className="auth-brand-feature-dot" />
            Upload company-specific support guidelines
          </div>
          <div className="auth-brand-feature">
            <span className="auth-brand-feature-dot" />
            Get AI-powered response recommendations
          </div>
          <div className="auth-brand-feature">
            <span className="auth-brand-feature-dot" />
            Track conversation history across companies
          </div>
        </div>
      </div>

      <div className="auth-form-side">
        <div className="auth-card card">
          <h2>Welcome back</h2>
          <p className="auth-card-subtitle">Sign in to your account to continue</p>

          {error && <div className="auth-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="input-group">
              <label className="input-label">Username</label>
              <input
                type="text"
                className="input-field"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your username"
                required
              />
            </div>
            <div className="input-group">
              <label className="input-label">Password</label>
              <input
                type="password"
                className="input-field"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="auth-footer">
            Don't have an account? <Link to="/register" style={{ fontWeight: 500 }}>Create one</Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;