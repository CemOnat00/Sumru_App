import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_PROFILE, isProfileCode, type ProfileCode } from './types';

// Sürümlü anahtarlar. Engel türü sağlık ilişkili hassas veridir (KVKK özel nitelikli); yalnızca
// cihazda durur, hesaba bağlı değildir ve sunucuya gönderilmez (rotaya yalnızca
// hareket_kisitli/standart kodu gider). Yedekleme kararı için bkz. architecture.md ADR (T-103).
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
