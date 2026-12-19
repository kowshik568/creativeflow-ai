import { useCallback, useEffect, useState } from 'react';
import type { AuthStatusResponse } from '../types/agent';

export function useAuth() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshAuth = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/me', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (res.ok) {
        const data = (await res.json()) as AuthStatusResponse;
        setAuthStatus(data);
        setError(null);
      } else {
        setAuthStatus({
          authenticated: false,
          user: null,
          authMode: 'env',
          setupRequired: false,
        });
      }
    } catch {
      setError('Unable to reach the CREATIVEFLOW authentication server.');
      setAuthStatus({
        authenticated: false,
        user: null,
        authMode: 'env',
        setupRequired: false,
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const login = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setIsSubmitting(true);
      setError(null);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ email, password }),
        });
        const payload = (await res.json()) as Partial<AuthStatusResponse> & {
          message?: string;
          code?: string;
        };
        if (!res.ok) {
          setError(payload.message || 'Sign in failed. Check your credentials.');
          if (payload.code === 'AUTH_SETUP_REQUIRED') {
            await refreshAuth();
          }
          return false;
        }
        setAuthStatus({
          authenticated: true,
          user: payload.user ?? null,
          authMode: payload.authMode ?? 'env',
          setupRequired: false,
        });
        return true;
      } catch {
        setError('Network error while signing in. Please try again.');
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [refreshAuth],
  );

  const setupEvaluator = useCallback(
    async (email: string, password: string, name?: string): Promise<boolean> => {
      setIsSubmitting(true);
      setError(null);
      try {
        const res = await fetch('/api/auth/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ email, password, name }),
        });
        const payload = (await res.json()) as Partial<AuthStatusResponse> & {
          message?: string;
          code?: string;
        };
        if (!res.ok) {
          setError(payload.message || 'Could not initialize evaluator account.');
          if (payload.code === 'SETUP_ALREADY_CLAIMED') {
            await refreshAuth();
          }
          return false;
        }
        setAuthStatus({
          authenticated: true,
          user: payload.user ?? null,
          authMode: payload.authMode ?? 'setup_claimed',
          setupRequired: false,
        });
        return true;
      } catch {
        setError('Network error while initializing studio access.');
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [refreshAuth],
  );

  const register = useCallback(
    async (email: string, password: string, name?: string): Promise<boolean> => {
      setIsSubmitting(true);
      setError(null);
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ email, password, name }),
        });
        const payload = (await res.json()) as Partial<AuthStatusResponse> & {
          message?: string;
          code?: string;
        };
        if (!res.ok) {
          setError(payload.message || 'Could not create your account.');
          return false;
        }
        setAuthStatus({
          authenticated: true,
          user: payload.user ?? null,
          authMode: payload.authMode ?? 'env',
          setupRequired: false,
        });
        return true;
      } catch {
        setError('Network error while creating account. Please try again.');
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (res.ok) {
        const payload = (await res.json()) as AuthStatusResponse;
        setAuthStatus(payload);
        return;
      }
    } catch {
      // Clear local session view even if request fails, then re-verify
    } finally {
      setIsSubmitting(false);
    }
    setAuthStatus((prev) => ({
      authenticated: false,
      user: null,
      authMode: prev?.authMode ?? 'env',
      setupRequired: prev?.authMode === 'setup_required',
    }));
  }, []);

  const markUnauthenticated = useCallback(() => {
    setAuthStatus((prev) => ({
      authenticated: false,
      user: null,
      authMode: prev?.authMode ?? 'env',
      setupRequired: prev?.authMode === 'setup_required',
    }));
    setError('Your session has expired. Please sign in again.');
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    authStatus,
    isLoading,
    isSubmitting,
    error,
    clearError,
    refreshAuth,
    login,
    register,
    setupEvaluator,
    logout,
    markUnauthenticated,
  };
}
