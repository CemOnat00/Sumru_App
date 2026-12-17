import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { clearAddPointDraft } from '@/points/draft-storage';

// Oturum arayüzü Ali'nin T-54 `useAuth()` API'sine yakın tutulur: { session, user, isLoading }.
// Giriş ekranı geldiğinde yalnızca bu dosya gerçek Supabase oturumuna bağlanır.
export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthSession {
  user: AuthUser;
}

export interface AuthState {
  session: AuthSession | null;
  user: AuthUser | null;
  isLoading: boolean;
}

// T-54 gelene kadar prototip akışını (E0 -> E1..E5) denemek için örnek oturum.
export const MOCK_AUTH_USER: AuthUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'ornek@sumru.local',
};

// Yalnızca geliştirme sürümünde VE açıkça istenirse etkin; veri kaynağı (fixture) tek başına açmaz.
export function isMockAuthEnabled(): boolean {
  return __DEV__ && process.env.EXPO_PUBLIC_MOCK_AUTH === 'true';
}

interface AuthContextValue extends AuthState {
  signInMock: (() => void) | null;
  signOutMock: (() => void) | null;
}

const SIGNED_OUT: AuthContextValue = {
  session: null,
  user: null,
  isLoading: false,
  signInMock: null,
  signOutMock: null,
};

const AuthSessionContext = createContext<AuthContextValue>(SIGNED_OUT);

export function AuthSessionProvider({
  children,
  initialUser = null,
}: {
  children: ReactNode;
  initialUser?: AuthUser | null;
}) {
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const mockEnabled = isMockAuthEnabled();

  // Çıkış yapılınca (kullanıcı kaybolunca) o kullanıcının nokta taslağı silinir.
  const lastUserId = useRef<string | null>(initialUser?.id ?? null);
  useEffect(() => {
    const previous = lastUserId.current;
    lastUserId.current = user?.id ?? null;
    if (previous && !user) void clearAddPointDraft(previous);
  }, [user]);

  const signInMock = useCallback(() => setUser(MOCK_AUTH_USER), []);
  const signOutMock = useCallback(() => setUser(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session: user ? { user } : null,
      user,
      isLoading: false,
      signInMock: mockEnabled ? signInMock : null,
      signOutMock: mockEnabled ? signOutMock : null,
    }),
    [mockEnabled, signInMock, signOutMock, user],
  );

  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

export function useAuth(): AuthState {
  const { session, user, isLoading } = useContext(AuthSessionContext);
  return { session, user, isLoading };
}

// Mock oturum etkinse "Giriş yap" için işlev, değilse null (o zaman `useLoginSoon` gösterilir).
export function useMockSignIn(): (() => void) | null {
  return useContext(AuthSessionContext).signInMock;
}

export function useMockSignOut(): (() => void) | null {
  return useContext(AuthSessionContext).signOutMock;
}
