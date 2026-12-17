import type { Session, User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { authErrorMessageKey, type AuthErrorKey } from '@/auth/errors';
import {
  isPasswordResetUrl,
  parseAuthCallbackUrl,
  passwordResetRedirectUrl,
} from '@/auth/recovery-link';
import { normalizeEmail } from '@/auth/validation';
import { getSupabase } from '@/lib/supabase';

export interface AuthActionResult {
  ok: boolean;
  errorKey?: AuthErrorKey;
  /** Kayıt sonrası e-posta doğrulaması bekleniyorsa true (oturum henüz açılmadı). */
  needsEmailConfirmation?: boolean;
}

/**
 * Şifre sıfırlama bağlantısının durumu:
 * - checking: uygulama açılış bağlantısı henüz okunmadı
 * - none: işlenen sıfırlama bağlantısı yok
 * - verifying: bağlantıdaki belirteçlerle oturum kuruluyor
 * - ready: yeni şifre belirlenebilir (kurtarma oturumu açık)
 * - invalid: bağlantı geçersiz veya süresi dolmuş
 */
export type PasswordRecoveryState = 'checking' | 'none' | 'verifying' | 'ready' | 'invalid';

export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  isConfigured: boolean;
  passwordRecovery: PasswordRecoveryState;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (email: string, password: string) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
  resetPassword: (email: string) => Promise<AuthActionResult>;
  updatePassword: (password: string) => Promise<AuthActionResult>;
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
  passwordRecovery: 'none',
  signIn: async () => NOT_CONFIGURED,
  signUp: async () => NOT_CONFIGURED,
  signOut: async () => NOT_CONFIGURED,
  resetPassword: async () => NOT_CONFIGURED,
  updatePassword: async () => NOT_CONFIGURED,
};

const AuthContext = createContext<AuthContextValue>(defaultContextValue);

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = getSupabase();
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(client !== null);
  const [passwordRecovery, setPasswordRecovery] = useState<PasswordRecoveryState>(
    client ? 'checking' : 'none',
  );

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

    const { data } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setIsLoading(false);
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery('ready');
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  // Supabase RN önerisi: belirteç yenileme yalnızca uygulama ön plandayken çalışsın.
  useEffect(() => {
    if (!client) return;
    if (AppState.currentState === 'active') void client.auth.startAutoRefresh();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void client.auth.startAutoRefresh();
      else void client.auth.stopAutoRefresh();
    });
    return () => sub.remove();
  }, [client]);

  // Şifre sıfırlama e-postasındaki bağlantı (sumru://auth/reset-password#access_token=...).
  // Uygulama kapalıyken açılış bağlantısı, açıkken 'url' olayı ile gelir. URL loglanmaz.
  useEffect(() => {
    if (!client) return;
    let active = true;

    const handleUrl = async (url: string | null) => {
      if (!isPasswordResetUrl(url)) return false;
      const parsed = parseAuthCallbackUrl(url);
      if (parsed.kind === 'error' || parsed.kind === 'empty') {
        if (active) setPasswordRecovery('invalid');
        return true;
      }
      if (active) setPasswordRecovery('verifying');
      try {
        const { error } =
          parsed.kind === 'session'
            ? await client.auth.setSession({
                access_token: parsed.accessToken,
                refresh_token: parsed.refreshToken,
              })
            : await client.auth.exchangeCodeForSession(parsed.code);
        if (active) setPasswordRecovery(error ? 'invalid' : 'ready');
      } catch {
        if (active) setPasswordRecovery('invalid');
      }
      return true;
    };

    void Linking.getInitialURL()
      .then(async (url) => {
        const handled = await handleUrl(url);
        if (!handled && active) {
          setPasswordRecovery((prev) => (prev === 'checking' ? 'none' : prev));
        }
      })
      .catch(() => {
        if (active) setPasswordRecovery((prev) => (prev === 'checking' ? 'none' : prev));
      });

    const sub = Linking.addEventListener('url', ({ url }) => {
      void handleUrl(url);
    });
    return () => {
      active = false;
      sub.remove();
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
        // E-posta doğrulaması açıkken kayıtlı bir adres hata DÖNMEZ ({ identities: [] },
        // session: null). Hesabın varlığını açık etmemek için bu durum da aynı nötr "doğrulama"
        // sonucuna gider; ekrandaki metin iki durumu da kapsar (yeni hesap / zaten kayıtlı).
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
      if (error) {
        // Varsayılan 'global' çıkış sunucuya ulaşamazsa (ör. internet yok) yerel oturumu
        // silmez; kullanıcı yine de bu cihazda çıkış yapabilmeli.
        await client.auth.signOut({ scope: 'local' });
      }
      setSession(null);
      setPasswordRecovery((prev) => (prev === 'ready' ? 'none' : prev));
      return { ok: true };
    } catch (err) {
      return { ok: false, errorKey: authErrorMessageKey(err) };
    }
  }, [client]);

  const resetPassword = useCallback(
    async (rawEmail: string): Promise<AuthActionResult> => {
      if (!client) return NOT_CONFIGURED;
      try {
        const { error } = await client.auth.resetPasswordForEmail(normalizeEmail(rawEmail), {
          redirectTo: passwordResetRedirectUrl(),
        });
        if (error) return { ok: false, errorKey: authErrorMessageKey(error) };
        return { ok: true };
      } catch (err) {
        return { ok: false, errorKey: authErrorMessageKey(err) };
      }
    },
    [client],
  );

  const updatePassword = useCallback(
    async (password: string): Promise<AuthActionResult> => {
      if (!client) return NOT_CONFIGURED;
      try {
        const { error } = await client.auth.updateUser({ password });
        if (error) return { ok: false, errorKey: authErrorMessageKey(error) };
        setPasswordRecovery('none');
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
      passwordRecovery,
      signIn,
      signUp,
      signOut,
      resetPassword,
      updatePassword,
    }),
    [
      session,
      isLoading,
      client,
      passwordRecovery,
      signIn,
      signUp,
      signOut,
      resetPassword,
      updatePassword,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
