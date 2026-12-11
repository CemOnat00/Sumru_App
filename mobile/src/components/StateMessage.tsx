import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';

import { useDelayedAnnounce } from '@/a11y/announce';
import { useFocusOnMount } from '@/a11y/focus';
import { colors, radius, space, stroke } from '@/theme/tokens';

interface StateMessageProps {
  /** Yükleniyor / boş / hata metni; ekranda görünür ve ekran okuyucuya duyurulur. */
  text: string;
  busy?: boolean;
  testID?: string;
  /** true ise kutu bağlanınca ekran okuyucu odağı metne gider ("Tekrar dene" sonrası odak kaybolmasın). */
  focusOnMount?: boolean;
  children?: React.ReactNode;
}

// Tek duyuru kanalı (home ile aynı desen): iOS'ta gecikmeli announceForAccessibility, Android'de
// canlı bölge. Canlı bölge yalnızca metin görünümündedir; children (ör. "Tekrar dene") dışarıdadır.
// Metin her durumda ekranda da görünür (hiçbir bilgi yalnızca sesle verilmez).
export function StateMessage({ text, busy, testID, focusOnMount, children }: StateMessageProps) {
  useDelayedAnnounce(text);
  const textRef = useFocusOnMount(Boolean(focusOnMount));

  return (
    <View style={styles.box} testID={testID}>
      <View
        ref={textRef}
        accessible
        accessibilityLabel={text}
        accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}
        style={styles.row}
      >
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
