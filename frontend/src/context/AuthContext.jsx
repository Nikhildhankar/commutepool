
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setAccessToken, singleFlightRefresh } from '../api/client.js';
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
    const me = await apiFetch('/me', { schema: UserMeSchema });
    setUser(me);
    return me;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await singleFlightRefresh();
        if (token && active) {
          await refreshMe().catch(() => {
            if (active) setUser(null);
          });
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
    async (identifier, password) => {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: { identifier, password },
        retry: false,
      });
      setAccessToken(data.access_token);
      return refreshMe();
    },
    [refreshMe]
  );

  const verifyOtp = useCallback(
    async ({ phone, code, name, password, email }) => {
      const body = { phone, code };
      if (name) body.name = name;
      if (password) body.password = password;
      if (email) body.email = email;
      const data = await apiFetch('/auth/otp/verify', {
        method: 'POST',
        body,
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
    <AuthContext.Provider value={{ user, loading, mode, setMode, login, verifyOtp, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function useOptionalAuth() {
  return useContext(AuthContext);
}
