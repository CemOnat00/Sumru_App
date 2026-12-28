import { ActivityIndicator, Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';

import { useDelayedAnnounce } from '@/a11y/announce';
import { colors, space } from '@/theme/tokens';

interface LiveStatusProps {
  /** Görünür metin (yükleniyor, sonuç özeti, sayaç). Boşsa hiçbir şey görünmez ve duyurulmaz. */
  text: string;
  /** Ekran okuyucu etiketi (kısaltmasız); verilmezse text. Duyuru da bunu söyler. */
  label?: string;
  /**
   * iOS duyurusuna eklenen metin (ayrı bir uyarı şeridinde görünür). İki ayrı duyuru birbirini
   * keseceği için tek duyuruda söylenir; Android'de şeridin kendi canlı bölgesi okur.
   */
  announceAlso?: string;
  busy?: boolean;
  /** Aynı metin yeniden duyurulsun diye değişen sayı (ör. dataUpdatedAt). */
  tick?: number;
  testID?: string;
  style?: TextStyle;
}

// Her zaman bağlı kalan tek durum bölgesi: "yükleniyor" -> sonuç aynı Text içinde değişir, böylece
// bitiş de duyurulur (Android: canlı bölge; iOS: gecikmeli announceForAccessibility). Metin her
// durumda ekranda da görünür.
export function LiveStatus({
  text,
  label,
  announceAlso,
  busy,
  tick = 0,
  testID,
  style,
}: LiveStatusProps) {
  const spoken = label ?? text;
  useDelayedAnnounce(announceAlso ? `${spoken} ${announceAlso}` : spoken, tick);
  return (
    <View style={styles.row}>
      {busy ? <ActivityIndicator color={colors.icon.primary} /> : null}
      <Text
        accessibilityLabel={text ? (label ?? text) : undefined}
        accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}
        maxFontSizeMultiplier={2}
        style={[styles.text, style]}
        testID={testID}
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  text: { flexShrink: 1, color: colors.text.primary },
});
