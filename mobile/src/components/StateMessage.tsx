import { useEffect } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { colors, radius, space, stroke } from '@/theme/tokens';

interface StateMessageProps {
  /** Yükleniyor / boş / hata metni; ekranda görünür ve ekran okuyucuya duyurulur. */
  text: string;
  busy?: boolean;
  testID?: string;
  children?: React.ReactNode;
}

// Tek duyuru kanalı (home ile aynı desen): iOS'ta announceForAccessibility, Android'de canlı
// bölge. Metin her durumda ekranda da görünür (hiçbir bilgi yalnızca sesle verilmez).
export function StateMessage({ text, busy, testID, children }: StateMessageProps) {
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [text]);

  return (
    <View
      style={styles.box}
      accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}
      testID={testID}
    >
      <View accessible accessibilityLabel={text} style={styles.row}>
        {busy ? <ActivityIndicator color={colors.icon.primary} /> : null}
        <Text maxFontSizeMultiplier={2} style={styles.text}>
          {text}
        </Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: space[3],
    padding: space[4],
    margin: space[3],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  text: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: colors.text.primary },
});
