import React, { useState } from 'react';
import { LOGO_URL } from '../constants/courses';
import { useAuth } from '../context/AuthContext';

export default function Navbar({ onToggleSidebar }) {
  const { user, logout } = useAuth();
  const [logoOk, setLogoOk] = useState(Boolean(LOGO_URL));

  return (
    <nav className="app-nav">
      <div className="nav-inner">
        <div className="nav-brand">
          <button
            type="button"
            className="btn-menu"
            onClick={onToggleSidebar}
            aria-label="Open menu"
            title="Menu"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="4" y1="7" x2="20" y2="7" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="17" x2="20" y2="17" />
            </svg>
          </button>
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
          <div className="nav-brand-text">
            <h2>Staff Portal</h2>
            <div className="nav-sub">Agri &amp; Allied Colleges</div>
          </div>
        </div>

        <div className="nav-user">
          <div className="user-info">
            <div className="welcome">Welcome, {user?.full_name || user?.user_id}</div>
            <div className="role">{user?.role || 'staff'}</div>
          </div>
          <button type="button" className="btn-logout" onClick={logout}>
            Logout
          </button>
        </div>
      </div>
    </nav>
  );
}
