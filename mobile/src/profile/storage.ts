import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_PROFILE, isProfileCode, type ProfileCode } from './types';

// Sürümlü anahtarlar. Profil ve ilk açılış bilgisi küçük ve gizli değildir (secure-store değil).
export const PROFILE_KEY = 'sumru.profile.v1';
export const PROFILE_ASKED_KEY = 'sumru.onboarding.profileAsked.v1';

export async function loadProfile(): Promise<ProfileCode> {
  try {
    const value = await AsyncStorage.getItem(PROFILE_KEY);
    return isProfileCode(value) ? value : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

export async function saveProfile(code: ProfileCode): Promise<void> {
  try {
    await AsyncStorage.setItem(PROFILE_KEY, code);
  } catch {
    // Saklanamazsa seçim oturum boyunca bellekte kalır.
  }
}

export async function loadProfileAsked(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(PROFILE_ASKED_KEY)) === 'true';
  } catch {
    return false;
  }
}

export async function saveProfileAsked(): Promise<void> {
  try {
    await AsyncStorage.setItem(PROFILE_ASKED_KEY, 'true');
  } catch {
    // Saklanamazsa soru bir sonraki açılışta yeniden gösterilir.
  }
}
