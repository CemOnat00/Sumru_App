import { Platform, StyleSheet, Text, View } from 'react-native';

import { useDelayedAnnounce } from '@/a11y/announce';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { colors, radius, space, stroke } from '@/theme/tokens';

interface StatusBannerProps {
  variant: 'error' | 'success';
  message: string;
  announceTick?: number;
  testID?: string;
}

// Figma Durum şeridi (D2 hata / D4 başarı): ikon + yüksek kontrastlı metin; tek kanaldan duyurulur.
export function StatusBanner({ variant, message, announceTick = 0, testID }: StatusBannerProps) {
  useDelayedAnnounce(message, announceTick);

  const isError = variant === 'error';
  const iconName = isError ? 'error' : 'check_circle';
  const iconColor = isError ? colors.status.errorBorder : colors.status.successBorder;

  return (
    <View
      accessible
      accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}
      style={[styles.banner, isError ? styles.errorBanner : styles.successBanner]}
      testID={testID}
    >
      <View style={styles.iconWrap}>
        <MaterialIcon name={iconName} size={22} color={iconColor} />
      </View>
      <Text maxFontSizeMultiplier={2} style={styles.message}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[3],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
  },
  errorBanner: {
    backgroundColor: colors.status.errorBg,
    borderColor: colors.status.errorBorder,
  },
  successBanner: {
    backgroundColor: colors.status.successBg,
    borderColor: colors.status.successBorder,
  },
  iconWrap: {
    marginTop: 1,
  },
  message: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
    color: colors.text.primary,
  },
});
