import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { authErrorMessageKey, type AuthErrorKey } from '@/auth/errors';
import { normalizeEmail } from '@/auth/validation';
import { getSupabase } from '@/lib/supabase';

export interface AuthActionResult {
  ok: boolean;
  errorKey?: AuthErrorKey;
  /** Kayıt sonrası e-posta doğrulaması bekleniyorsa true (oturum henüz açılmadı). */
  needsEmailConfirmation?: boolean;
}

export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (email: string, password: string) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
  resetPassword: (email: string) => Promise<AuthActionResult>;
}

const NOT_CONFIGURED: AuthActionResult = {
  ok: false,
  errorKey: 'auth.errors.notConfigured',
};

const defaultContextValue: AuthContextValue = {
  session: null,
  user: null,
  isLoading: false,
  isConfigured: false,
  signIn: async () => NOT_CONFIGURED,
  signUp: async () => NOT_CONFIGURED,
  signOut: async () => NOT_CONFIGURED,
  resetPassword: async () => NOT_CONFIGURED,
};

const AuthContext = createContext<AuthContextValue>(defaultContextValue);

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = getSupabase();
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(client !== null);

  useEffect(() => {
    if (!client) return;

    let active = true;
    void client.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session ?? null);
        setIsLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setSession(null);
        setIsLoading(false);
      });

    const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setIsLoading(false);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  const signIn = useCallback(
    async (rawEmail: string, password: string): Promise<AuthActionResult> => {
      if (!client) return NOT_CONFIGURED;
      try {
        const { data, error } = await client.auth.signInWithPassword({
          email: normalizeEmail(rawEmail),
          password,
        });
        if (error) return { ok: false, errorKey: authErrorMessageKey(error) };
        if (data.session) setSession(data.session);
        return { ok: true };
      } catch (err) {
        return { ok: false, errorKey: authErrorMessageKey(err) };
      }
    },
    [client],
  );

  const signUp = useCallback(
    async (rawEmail: string, password: string): Promise<AuthActionResult> => {
      if (!client) return NOT_CONFIGURED;
      try {
        const { data, error } = await client.auth.signUp({
          email: normalizeEmail(rawEmail),
          password,
        });
        if (error) return { ok: false, errorKey: authErrorMessageKey(error) };
        if (data.session) {
          setSession(data.session);
          return { ok: true, needsEmailConfirmation: false };
        }
        return { ok: true, needsEmailConfirmation: true };
      } catch (err) {
        return { ok: false, errorKey: authErrorMessageKey(err) };
      }
    },
    [client],
  );

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    if (!client) return NOT_CONFIGURED;
    try {
      const { error } = await client.auth.signOut();
      if (error) return { ok: false, errorKey: authErrorMessageKey(error) };
      setSession(null);
      return { ok: true };
    } catch (err) {
      return { ok: false, errorKey: authErrorMessageKey(err) };
    }
  }, [client]);

  const resetPassword = useCallback(
    async (rawEmail: string): Promise<AuthActionResult> => {
      if (!client) return NOT_CONFIGURED;
      try {
        const { error } = await client.auth.resetPasswordForEmail(normalizeEmail(rawEmail));
        if (error) return { ok: false, errorKey: authErrorMessageKey(error) };
        return { ok: true };
      } catch (err) {
        return { ok: false, errorKey: authErrorMessageKey(err) };
      }
    },
    [client],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      isLoading: client !== null && isLoading,
      isConfigured: client !== null,
      signIn,
      signUp,
      signOut,
      resetPassword,
    }),
    [session, isLoading, client, signIn, signUp, signOut, resetPassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
