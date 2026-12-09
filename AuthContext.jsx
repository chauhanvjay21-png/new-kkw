import React, { createContext, useContext, useState } from 'react';
import { apiRequest, getStoredSession, setStoredSession } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredSession());

  async function login({ user_id, password, captcha_id, captcha_answer }) {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { user_id, password, captcha_id, captcha_answer },
    });
    const normalized = {
      ...data,
      role: String(data.role || '').toLowerCase().trim(),
    };
    setStoredSession(normalized);
    setUser(normalized);
    return normalized;
  }

  async function logout() {
    if (user?.token) {
      apiRequest('/api/auth/logout', { method: 'POST', token: user.token }).catch(() => {});
    }
    setStoredSession(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
