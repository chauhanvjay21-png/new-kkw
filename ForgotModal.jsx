import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

export default function ForgotModal({ initialTab = 'password', onClose, onRecoveredUserId }) {
  const [tab, setTab] = useState(initialTab); // 'password' | 'username'
  const [step, setStep] = useState(1); // 1 = request OTP, 2 = verify OTP (+ reset), 3 = done

  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [captcha, setCaptcha] = useState({ captcha_id: '', image: '' });
  const [captchaAnswer, setCaptchaAnswer] = useState('');

  const [challengeId, setChallengeId] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveredUserId, setRecoveredUserId] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');

  async function loadCaptcha() {
    try {
      const data = await apiRequest('/api/auth/captcha');
      setCaptcha(data);
      setCaptchaAnswer('');
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    setStep(1);
    setError('');
    setSuccessMsg('');
    setDevOtpHint('');
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    loadCaptcha();
  }, [tab]);

  async function handleRequestOtp(e) {
    e.preventDefault();
    setError('');
    setDevOtpHint('');
    setLoading(true);
    try {
      if (tab === 'password') {
        const res = await apiRequest('/api/auth/forgot-password', {
          method: 'POST',
          body: {
            identifier: identifier.trim(),
            captcha_id: captcha.captcha_id,
            captcha_answer: captchaAnswer.trim(),
          },
        });
        setChallengeId(res.challenge_id);
        setMaskedEmail(res.masked_email);
        if (res.dev_otp) setDevOtpHint(`Dev mode (SMTP unset) — OTP: ${res.dev_otp}`);
        setStep(2);
      } else {
        const res = await apiRequest('/api/auth/forgot-username', {
          method: 'POST',
          body: {
            email: email.trim(),
            captcha_id: captcha.captcha_id,
            captcha_answer: captchaAnswer.trim(),
          },
        });
        setChallengeId(res.challenge_id);
        setMaskedEmail(res.masked_email);
        if (res.dev_otp) setDevOtpHint(`Dev mode (SMTP unset) — OTP: ${res.dev_otp}`);
        setStep(2);
      }
    } catch (err) {
      setError(err.message);
      loadCaptcha();
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyStep(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (tab === 'password') {
        if (newPassword.length < 8) {
          throw new Error('New password must be at least 8 characters.');
        }
        if (newPassword !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        const res = await apiRequest('/api/auth/reset-password', {
          method: 'POST',
          body: {
            challenge_id: challengeId,
            otp: otp.trim(),
            new_password: newPassword,
          },
        });
        setSuccessMsg(res.message);
        setStep(3);
      } else {
        const res = await apiRequest('/api/auth/verify-username-otp', {
          method: 'POST',
          body: {
            challenge_id: challengeId,
            otp: otp.trim(),
          },
        });
        setRecoveredUserId(res.user_id);
        setSuccessMsg(res.message);
        if (onRecoveredUserId && res.user_id) {
          onRecoveredUserId(res.user_id.split(',')[0].trim());
        }
        setStep(3);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Recover Credentials">
        <div className="modal-header">
          <h2>Recover Account Access</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="type-tabs" role="tablist">
          <button
            type="button"
            className={`type-tab ${tab === 'password' ? 'active' : ''}`}
            onClick={() => setTab('password')}
          >
            🔑 Forgot Password
          </button>
          <button
            type="button"
            className={`type-tab ${tab === 'username' ? 'active' : ''}`}
            onClick={() => setTab('username')}
          >
            👤 Forgot User ID
          </button>
        </div>

        {error && <div className="alert-error">{error}</div>}
        {devOtpHint && <div className="alert-dev">{devOtpHint}</div>}

        {step === 1 && (
          <form onSubmit={handleRequestOtp}>
            {tab === 'password' ? (
              <div className="form-group">
                <label>User ID or Registered Email</label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. principal.agri or name@kkwagh.edu.in"
                />
              </div>
            ) : (
              <div className="form-group">
                <label>Registered Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email stored in portal database"
                />
              </div>
            )}

            <div className="form-group">
              <label>Security CAPTCHA</label>
              <div className="captcha-box">
                {captcha.image && (
                  <img className="captcha-img" src={captcha.image} alt="CAPTCHA challenge" />
                )}
                <button type="button" className="captcha-refresh" onClick={loadCaptcha}>
                  ↻ New Code
                </button>
              </div>
              <input
                type="text"
                required
                value={captchaAnswer}
                onChange={(e) => setCaptchaAnswer(e.target.value)}
                placeholder="Type the 5 characters above"
                autoComplete="off"
              />
            </div>

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Sending OTP...' : 'Send OTP to Registered Email'}
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleVerifyStep}>
            <div className="alert-success">
              A 6-digit OTP has been sent to <strong>{maskedEmail}</strong>.
            </div>
            <div className="form-group">
              <label>6-Digit OTP</label>
              <input
                type="text"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="Enter 6-digit OTP"
                autoComplete="one-time-code"
              />
            </div>

            {tab === 'password' && (
              <>
                <div className="form-group">
                  <label>New Password (min 8 chars)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new strong password"
                  />
                </div>
                <div className="form-group">
                  <label>Confirm New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                  />
                </div>
              </>
            )}

            <div className="modal-actions">
              <button type="button" className="btn-cancel" onClick={() => setStep(1)}>
                Back
              </button>
              <button type="submit" className="btn-save" disabled={loading}>
                {loading
                  ? 'Verifying...'
                  : tab === 'password'
                  ? 'Verify OTP & Reset Password'
                  : 'Verify OTP & Show User ID'}
              </button>
            </div>
          </form>
        )}

        {step === 3 && (
          <div>
            <div className="alert-success">{successMsg}</div>
            {recoveredUserId && (
              <div className="panel" style={{ textAlign: 'center', marginBottom: 16 }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--text3)', fontWeight: 700 }}>
                  YOUR REGISTERED USER ID
                </div>
                <div
                  style={{
                    fontSize: '1.3rem',
                    fontWeight: 800,
                    color: 'var(--p)',
                    marginTop: 6,
                  }}
                >
                  {recoveredUserId}
                </div>
              </div>
            )}
            <button type="button" className="btn-primary" onClick={onClose}>
              Return to Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
