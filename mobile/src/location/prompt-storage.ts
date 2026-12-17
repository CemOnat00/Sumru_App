import AsyncStorage from '@react-native-async-storage/async-storage';

export const LOCATION_PROMPT_SEEN_KEY = 'sumru.location.promptSeen.v1';

// Konum izni ön ekranının (Figma F3) daha önce gösterilip gösterilmediğini saklar.
// Depolama okunamazsa hata fırlatmaz, varsayılan false döner.
export async function hasSeenLocationPrompt(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(LOCATION_PROMPT_SEEN_KEY)) === 'true';
  } catch {
    return false;
  }
}

export async function markLocationPromptSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCATION_PROMPT_SEEN_KEY, 'true');
  } catch {
    // Depolama hatası akışı engellemez.
  }
}

export async function clearLocationPromptSeen(): Promise<void> {
  try {
    await AsyncStorage.removeItem(LOCATION_PROMPT_SEEN_KEY);
  } catch {
    // Depolama hatası akışı engellemez.
  }
}
