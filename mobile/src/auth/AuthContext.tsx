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
 * - verifying: bağlantıdaki kod oturuma çevriliyor
 * - ready: yeni şifre belirlenebilir (kurtarma oturumu açık)
 * - invalid: bağlantı geçersiz, süresi dolmuş, başka cihazda istenmiş ya da kurtarma bağlantısı değil
 * - signedIn: bağlantı geldiğinde cihazda zaten oturum açıktı; bağlantı işlenmedi
 * - completed: yeni şifre kaydedildi
 */
export type PasswordRecoveryState =
  'checking' | 'none' | 'verifying' | 'ready' | 'invalid' | 'signedIn' | 'completed';

// Çıkışta kurtarma durumu sıfırlanır; açılış/doğrulama sürerken onların sonucu beklenir.
const resetRecoveryOnSignOut = (prev: PasswordRecoveryState): PasswordRecoveryState =>
  prev === 'checking' || prev === 'verifying' ? prev : 'none';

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
      if (event === 'SIGNED_OUT') setPasswordRecovery(resetRecoveryOnSignOut);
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

  // Şifre sıfırlama e-postasındaki bağlantı (sumru://auth/reset-password?code=...).
  // Uygulama kapalıyken açılış bağlantısı, açıkken 'url' olayı ile gelir. URL loglanmaz.
  // Güvenlik (PR #27): adres birebir eşleşmeli, yalnızca PKCE kodu kabul edilir (URL'deki belirteçler
  // asla setSession'a gitmez) ve cihazda oturum açıkken bağlantı işlenmez. URL'de `type` gelirse
  // `recovery` olmalıdır, ama PKCE yönlendirmesi genellikle `type` taşımaz; kurtarma akışını asıl
  // doğrulayan, exchangeCodeForSession'ın döndürdüğü `redirectType === 'recovery'` kontrolüdür.
  // Bilinen sınırlar TD-29'da.
  useEffect(() => {
    if (!client) return;
    let active = true;
    const settle = (next: PasswordRecoveryState) => {
      if (active) setPasswordRecovery(next);
    };

    const handleUrl = async (url: string | null) => {
      if (!isPasswordResetUrl(url)) return false;
      const parsed = parseAuthCallbackUrl(url);
      if (parsed.kind !== 'code' || (parsed.type !== null && parsed.type !== 'recovery')) {
        settle('invalid');
        return true;
      }
      try {
        const { data: current } = await client.auth.getSession();
        if (current.session) {
          // Açık oturum sessizce başka bir oturumla değiştirilmez.
          settle('signedIn');
          return true;
        }
        settle('verifying');
        const { data, error } = await client.auth.exchangeCodeForSession(
          parsed.code,
          parsed.flowId ? { flowId: parsed.flowId } : undefined,
        );
        const redirectType = (data as { redirectType?: string | null } | null)?.redirectType;
        if (error || !data?.session) {
          settle('invalid');
        } else if (redirectType !== 'recovery') {
          // Kod bu cihazdaki başka bir akışa (ör. kayıt doğrulaması) aitse kurtarma ekranı açılmaz.
          await client.auth.signOut({ scope: 'local' });
          settle('invalid');
        } else {
          settle('ready');
        }
      } catch {
        settle('invalid');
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
      setPasswordRecovery(resetRecoveryOnSignOut);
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
        // 'none' değil 'completed': ekran başarı görünümüne doğrudan geçer, arada "geçersiz
        // bağlantı" şeridi bir an bile çizilip okunmaz.
        setPasswordRecovery('completed');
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
