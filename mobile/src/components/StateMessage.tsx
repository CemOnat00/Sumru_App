import {
  ActivityIndicator,
  Platform,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';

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
  /** Zaten dolgulu bir kapsayıcının içindeyse dış boşluk yok: öteki içerikle aynı hizada durur. */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

// Tek duyuru kanalı (home ile aynı desen): iOS'ta gecikmeli announceForAccessibility, Android'de
// metnin kendisinde canlı bölge (View'de değil: Text'in içeriği değişince duyurulur). children
// (ör. "Tekrar dene") dışarıdadır.
// Metin her durumda ekranda da görünür (hiçbir bilgi yalnızca sesle verilmez).
export function StateMessage({
  text,
  busy,
  testID,
  focusOnMount,
  flush,
  style,
  children,
}: StateMessageProps) {
  useDelayedAnnounce(text);
  const textRef = useFocusOnMount(Boolean(focusOnMount));

  return (
    <View style={[styles.box, flush ? styles.flush : null, style]} testID={testID}>
      <View style={styles.row}>
        {busy ? <ActivityIndicator color={colors.icon.primary} /> : null}
        <Text
          ref={textRef}
          accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}
          maxFontSizeMultiplier={2}
          style={styles.text}
        >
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
    margin: space[4],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
  flush: { margin: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  text: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: colors.text.primary },
});
