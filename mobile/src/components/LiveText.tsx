import { Platform, StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { useDelayedAnnounce } from '@/a11y/announce';
import { colors, typography } from '@/theme/tokens';

interface LiveTextProps {
  /** Görünür durum metni; null ise hiçbir şey çizilmez. */
  message: string | null;
  /** Aynı metin yeniden duyurulsun diye artırılır (yalnızca iOS). */
  tick?: number;
  assertive?: boolean;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

// Görünür durum satırı. Canlı bölge yalnızca `Text` üzerindedir (Android); iOS'ta gecikmeli
// announceForAccessibility kullanılır. Bilgi yalnızca sesle verilmez: metin ekranda da görünür.
export function LiveText({ message, tick = 0, assertive = false, style, testID }: LiveTextProps) {
  useDelayedAnnounce(message, tick);
  if (!message) return null;
  return (
    <Text
      maxFontSizeMultiplier={2}
      accessibilityLiveRegion={
        Platform.OS === 'android' ? (assertive ? 'assertive' : 'polite') : undefined
      }
      style={[styles.text, style]}
      testID={testID}
    >
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { ...typography.note, color: colors.text.secondary },
});
