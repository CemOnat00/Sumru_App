import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { loadProfile, loadProfileAsked, saveProfile, saveProfileAsked } from './storage';
import { DEFAULT_PROFILE, type ProfileCode, type RouteProfile, routeProfileFor } from './types';

interface ProfileContextValue {
  profile: ProfileCode;
  // Rota hesabına giden profil (etkin olmayan seçimde hareket_kisitli).
  routeProfile: RouteProfile;
  setProfile: (code: ProfileCode) => void;
  // Saklanan değerler okundu mu (okunana kadar varsayılan görünür; yönlendirme beklemeli).
  ready: boolean;
  // İlk açılış profil sorusu daha önce gösterildi mi.
  profileAsked: boolean;
  markProfileAsked: () => void;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfileState] = useState<ProfileCode>(DEFAULT_PROFILE);
  const [profileAsked, setProfileAsked] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadProfile(), loadProfileAsked()]).then(([stored, asked]) => {
      if (cancelled) return;
      setProfileState(stored);
      setProfileAsked(asked);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setProfile = useCallback((code: ProfileCode) => {
    setProfileState(code);
    void saveProfile(code);
  }, []);

  const markProfileAsked = useCallback(() => {
    setProfileAsked(true);
    void saveProfileAsked();
  }, []);

  const value = useMemo(
    () => ({
      profile,
      routeProfile: routeProfileFor(profile),
      setProfile,
      ready,
      profileAsked,
      markProfileAsked,
    }),
    [profile, setProfile, ready, profileAsked, markProfileAsked],
  );
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile, ProfileProvider içinde kullanılmalı');
  return ctx;
}
