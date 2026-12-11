import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

// iOS'ta duyuru ekran geçişiyle çakışıp kesilmesin diye kısa gecikmeyle gönderilir.
export const ANNOUNCE_DELAY_MS = 500;

// Yalnızca iOS (Android'de canlı bölge kullanılır). `tick` değişince aynı metin yeniden duyurulur.
export function useDelayedAnnounce(message: string | null | undefined, tick = 0): void {
  useEffect(() => {
    if (!message || Platform.OS !== 'ios') return;
    const id = setTimeout(
      () => AccessibilityInfo.announceForAccessibility(message),
      ANNOUNCE_DELAY_MS,
    );
    return () => clearTimeout(id);
  }, [message, tick]);
}
