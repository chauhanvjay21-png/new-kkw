import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { LOGO_URL } from '../constants/courses';
import { useAuth } from '../context/AuthContext';
import ForgotModal from './ForgotModal';

export default function LoginScreen() {
  const { login } = useAuth();

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [captcha, setCaptcha] = useState({ captcha_id: '', image: '' });
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [notices, setNotices] = useState([]);
  const [logoOk, setLogoOk] = useState(Boolean(LOGO_URL));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [forgotTab, setForgotTab] = useState(null); // null | 'password' | 'username'

  async function refreshCaptcha() {
    try {
      const data = await apiRequest('/api/auth/captcha');
      setCaptcha(data);
      setCaptchaAnswer('');
    } catch {
      // keep silent if backend offline until login attempt
    }
  }

  async function loadPublicNotices() {
    try {
      const data = await apiRequest('/api/notices/public');
      setNotices((data.notices || []).filter((n) => n.active !== false));
    } catch {
      setNotices([]);
    }
  }

  useEffect(() => {
    refreshCaptcha();
    loadPublicNotices();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login({
        user_id: userId.trim(),
        password,
        captcha_id: captcha.captcha_id,
        captcha_answer: captchaAnswer.trim(),
      });
    } catch (err) {
      setError(err.message || 'Login failed');
      refreshCaptcha();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-stack">
        {notices.length > 0 && (
          <div className="login-notices">
            <div className="login-notices-title">📢 Announcements</div>
            {notices.map((n) => {
              const pri = (n.priority || 'normal').toLowerCase() === 'high' ? 'high' : 'normal';
              return (
                <div className={`notice-card ${pri}`} key={n.id}>
                  <div className="n-title">{n.title || 'Notice'}</div>
                  <div className="n-body">{n.message}</div>
                  <div className="n-meta">
                    {n.posted_at ? new Date(n.posted_at).toLocaleString() : ''}
                    {n.posted_by ? ` · ${n.posted_by}` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="login-card">
          <div className="login-logo">
            {logoOk ? (
              <img
                className="logo-img"
                src={LOGO_URL}
                alt="KKW Logo"
                onError={() => setLogoOk(false)}
              />
            ) : (
              <div className="mark-fallback">KKW</div>
            )}
            <h1>Staff Portal</h1>
            <div className="sub">K.K. Wagh Agriculture &amp; Allied Colleges</div>
            <div className="tag">Agri · ABM · Horti · Engg · Biotech · Food Tech</div>
          </div>

          {error && <div className="alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label>User ID</label>
              <input
                type="text"
                required
                autoComplete="username"
                placeholder="e.g. principal.agri"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Password</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Verification CAPTCHA</label>
              <div className="captcha-box">
                {captcha.image ? (
                  <img className="captcha-img" src={captcha.image} alt="Login CAPTCHA" />
                ) : (
                  <div className="captcha-img" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', color: 'var(--text3)' }}>
                    Loading CAPTCHA...
                  </div>
                )}
                <button type="button" className="captcha-refresh" onClick={refreshCaptcha}>
                  ↻ Refresh
                </button>
              </div>
              <input
                type="text"
                required
                autoComplete="off"
                placeholder="Enter the 5 characters shown above"
                value={captchaAnswer}
                onChange={(e) => setCaptchaAnswer(e.target.value)}
              />
            </div>

            <div className="forgot-links">
              <button
                type="button"
                className="link-btn"
                onClick={() => setForgotTab('username')}
              >
                Forgot User ID?
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={() => setForgotTab('password')}
              >
                Forgot Password?
              </button>
            </div>

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="login-footer">
            Authorized personnel only · Protected with CAPTCHA &amp; Email OTP<br />
            <span style={{ opacity: 0.85, marginTop: 6, display: 'inline-block' }}>
              Developed by <strong style={{ color: 'var(--p2)' }}>CTS Solutions</strong>
            </span>
          </div>
        </div>
      </div>

      {forgotTab && (
        <ForgotModal
          initialTab={forgotTab}
          onClose={() => setForgotTab(null)}
          onRecoveredUserId={(uid) => setUserId(uid)}
        />
      )}
    </div>
  );
}
