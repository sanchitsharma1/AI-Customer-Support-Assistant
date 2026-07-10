import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const Register = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await register(username, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.detail || 'Registration failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-brand">
        <h1>Get started in minutes</h1>
        <p>
          Create your account, add a company, upload support guidelines,
          and let AI help your team respond faster and more consistently.
        </p>
        <div className="auth-brand-features">
          <div className="auth-brand-feature">
            <span className="auth-brand-feature-dot" />
            Multi-company support with isolated guidelines
          </div>
          <div className="auth-brand-feature">
            <span className="auth-brand-feature-dot" />
            Secure JWT-based authentication
          </div>
          <div className="auth-brand-feature">
            <span className="auth-brand-feature-dot" />
            Powered by Google Gemini with RAG
          </div>
        </div>
      </div>

      <div className="auth-form-side">
        <div className="auth-card card">
          <h2>Create your account</h2>
          <p className="auth-card-subtitle">Set up your credentials to get started</p>

          {error && <div className="auth-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="input-group">
              <label className="input-label">Username</label>
              <input
                type="text"
                className="input-field"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Choose a username"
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
                placeholder="Choose a secure password"
                required
                minLength={6}
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
              {submitting ? 'Creating account...' : 'Create account'}
            </button>
          </form>

          <div className="auth-footer">
            Already have an account? <Link to="/login" style={{ fontWeight: 500 }}>Sign in</Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;