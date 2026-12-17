import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { isFixtureSource } from '@/config/data-source';
import { getSupabase } from '@/lib/supabase';

export interface AuthUser {
  id: string;
  email: string;
  isMock?: boolean;
}

// T-54 (Ali) gelene kadar prototip akışını (E0 -> E1..E5) denemek için kullanılan örnek oturum.
// Canlı ortamda EXPO_PUBLIC_DATA_SOURCE=live ve EXPO_PUBLIC_MOCK_AUTH!=true iken kapalıdır.
export const MOCK_AUTH_USER: AuthUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'ornek@sumru.local',
  isMock: true,
};

export function isMockAuthEnabled(): boolean {
  return isFixtureSource() || process.env.EXPO_PUBLIC_MOCK_AUTH === 'true';
}

interface AuthSessionValue {
  user: AuthUser | null;
  mockAuthEnabled: boolean;
  signInMock: () => void;
  signOut: () => void;
}

const AuthSessionContext = createContext<AuthSessionValue | null>(null);

export function AuthSessionProvider({
  children,
  initialUser = null,
}: {
  children: ReactNode;
  initialUser?: AuthUser | null;
}) {
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const mockAuthEnabled = isMockAuthEnabled();

  // Canlı Supabase oturumu varsa (T-54 entegrasyonu geldiğinde) otomatik okunur.
  useEffect(() => {
    if (initialUser !== null || isFixtureSource()) return;
    const supabase = getSupabase();
    if (!supabase?.auth?.getUser) return;
    let active = true;
    void supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!active || !data?.user) return;
        setUser({
          id: data.user.id,
          email: data.user.email ?? '',
          isMock: false,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialUser]);

  const signInMock = useCallback(() => {
    setUser(MOCK_AUTH_USER);
  }, []);

  const signOut = useCallback(() => {
    setUser(null);
  }, []);

  const value = useMemo<AuthSessionValue>(
    () => ({ user, mockAuthEnabled, signInMock, signOut }),
    [mockAuthEnabled, signInMock, signOut, user],
  );

  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

// Provider olmadan da güvenle çağrılabilir (ör. izole bileşen testleri).
export function useAuthSession(): AuthSessionValue {
  const ctx = useContext(AuthSessionContext);
  const [localUser, setLocalUser] = useState<AuthUser | null>(null);
  const fallback = useMemo<AuthSessionValue>(
    () => ({
      user: localUser,
      mockAuthEnabled: isMockAuthEnabled(),
      signInMock: () => setLocalUser(MOCK_AUTH_USER),
      signOut: () => setLocalUser(null),
    }),
    [localUser],
  );
  return ctx ?? fallback;
}
