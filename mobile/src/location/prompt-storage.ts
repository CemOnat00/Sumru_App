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

const seenListeners = new Set<() => void>();

// F3 görüldü olarak işaretlenince haber verir (ana ekran, F3'ten dönüşte şeridi gösterir).
export function onLocationPromptSeen(listener: () => void): () => void {
  seenListeners.add(listener);
  return () => {
    seenListeners.delete(listener);
  };
}

export async function markLocationPromptSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCATION_PROMPT_SEEN_KEY, 'true');
  } catch {
    // Depolama hatası akışı engellemez.
  }
  seenListeners.forEach((fn) => fn());
}

export async function clearLocationPromptSeen(): Promise<void> {
  try {
    await AsyncStorage.removeItem(LOCATION_PROMPT_SEEN_KEY);
  } catch {
    // Depolama hatası akışı engellemez.
  }
}
