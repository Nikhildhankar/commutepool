import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setAccessToken } from '../api/client.js';
import { UserMeSchema } from '../api/schemas.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setModeState] = useState(() => localStorage.getItem('cp_mode') || 'rider');

  const setMode = useCallback((nextMode) => {
    setModeState(nextMode);
    localStorage.setItem('cp_mode', nextMode);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const me = await apiFetch('/me', { schema: UserMeSchema });
      setUser(me);
      return me;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`${import.meta.env.VITE_API_BASE || '/api'}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        });
        if (res.ok) {
          const data = await res.json();
          setAccessToken(data.access_token);
          if (active) await refreshMe();
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshMe]);

  const login = useCallback(
    async (email, password) => {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: { email, password },
        retry: false,
      });
      setAccessToken(data.access_token);
      return refreshMe();
    },
    [refreshMe]
  );

  const logout = useCallback(async () => {
    await apiFetch('/auth/logout', { method: 'POST', retry: false }).catch(() => {});
    setAccessToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, mode, setMode, login, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
