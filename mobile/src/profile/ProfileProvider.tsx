import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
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
  // Yükleme sürerken kullanıcı seçim yaptıysa yükleme sonucu seçimi ezmesin.
  const userSetRef = useRef(false);
  const askedSetRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadProfile(), loadProfileAsked()]).then(([stored, asked]) => {
      if (cancelled) return;
      if (!userSetRef.current) setProfileState(stored);
      if (!askedSetRef.current) setProfileAsked(asked);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setProfile = useCallback((code: ProfileCode) => {
    userSetRef.current = true;
    setProfileState(code);
    void saveProfile(code);
  }, []);

  const markProfileAsked = useCallback(() => {
    askedSetRef.current = true;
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
