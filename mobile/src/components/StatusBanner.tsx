import { Platform, StyleSheet, Text, View } from 'react-native';

import { useDelayedAnnounce } from '@/a11y/announce';
import { ActionButton } from '@/components/ActionButton';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import { colors, radius, space, stroke } from '@/theme/tokens';

export type StatusBannerVariant = 'warning' | 'error' | 'info' | 'success';

interface StatusBannerProps {
  variant: StatusBannerVariant;
  /** Gösterilecek metin; null/boşken şerit çizilmez ama kapsayıcı (canlı bölge) bağlı kalır. */
  message: string | null | undefined;
  actionLabel?: string;
  actionHint?: string;
  onAction?: () => void;
  actionTestID?: string;
  /** Değişince aynı metin yeniden duyurulur (ör. art arda aynı hata). */
  announceTick?: number;
  testID?: string;
}

const VARIANT_STYLE: Record<
  StatusBannerVariant,
  { icon: IconName; iconColor: string; bg: string; border: string }
> = {
  error: {
    icon: 'error',
    iconColor: colors.status.errorBorder,
    bg: colors.status.errorBg,
    border: colors.status.errorBorder,
  },
  warning: {
    icon: 'warning',
    iconColor: colors.status.warningBorder,
    bg: colors.status.warningBg,
    border: colors.status.warningBorder,
  },
  info: {
    icon: 'info',
    iconColor: colors.status.infoBorder,
    bg: colors.status.infoBg,
    border: colors.status.infoBorder,
  },
  success: {
    icon: 'check_circle',
    iconColor: colors.status.successBorder,
    bg: colors.status.successBg,
    border: colors.status.successBorder,
  },
};

// Ortak durum şeridi (Figma Durum şeridi; D2 hata, D4 başarı, F3/A2 uyarı-bilgi).
// Tek duyuru kanalı: iOS'ta gecikmeli announceForAccessibility; Android'de HEP BAĞLI kapsayıcının
// canlı bölgesi (yeni bağlanan canlı bölgeyi TalkBack çoğu zaman okumaz, bkz. index.tsx).
// Hata şeridi accessibilityRole="alert" ve Android'de 'assertive'; diğerleri 'polite'.
// Metin her durumda ekranda da görünür (hiçbir bilgi yalnızca sesle verilmez).
export function StatusBanner({
  variant,
  message,
  actionLabel,
  actionHint,
  onAction,
  actionTestID,
  announceTick = 0,
  testID,
}: StatusBannerProps) {
  useDelayedAnnounce(message, announceTick);

  const isError = variant === 'error';
  const look = VARIANT_STYLE[variant];

  return (
    <View
      accessibilityLiveRegion={
        Platform.OS === 'android' ? (isError ? 'assertive' : 'polite') : undefined
      }
      testID={testID ? `${testID}-region` : undefined}
    >
      {message ? (
        <View
          style={[styles.banner, { backgroundColor: look.bg, borderColor: look.border }]}
          testID={testID}
        >
          <View
            accessible
            accessibilityRole={isError ? 'alert' : undefined}
            accessibilityLabel={message}
            style={styles.row}
          >
            <View style={styles.iconWrap}>
              <MaterialIcon name={look.icon} size={22} color={look.iconColor} />
            </View>
            <Text maxFontSizeMultiplier={2} style={styles.message}>
              {message}
            </Text>
          </View>
          {actionLabel && onAction ? (
            <ActionButton
              label={actionLabel}
              hint={actionHint}
              onPress={onAction}
              testID={actionTestID}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    gap: space[3],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[3],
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
