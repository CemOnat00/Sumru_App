import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { PROFILE_ICON } from '@/components/profile/ProfileOptionList';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { useProfile } from '@/profile/ProfileProvider';
import { colors, minTarget, space, typography } from '@/theme/tokens';

// "Profil: Görme engelli · Değiştir". Kullanıcının seçtiği profili gösterir ve profil ekranına
// götürür; seçim henüz desteklenmiyorsa rotanın hangi profille hesaplandığı altında yazar.
// Profil adı yazıyla verilir; simge yalnızca süstür.
export function RouteProfileLine() {
  const { t } = useTranslation();
  const { profile, routeProfile } = useProfile();
  const push = useGuardedPush();
  const name = t(`profile.options.${profile}.name`);
  // Seçilen profil rotaya gitmiyorsa (yedek profil kullanılıyor) açıkça söylenir.
  const unsupported = profile !== routeProfile;
  return (
    <View style={styles.wrap}>
      <View style={styles.row} testID="route-profile-line">
        <MaterialIcon name={PROFILE_ICON[profile]} size={24} color={colors.icon.primary} />
        <Text
          accessible
          accessibilityLabel={t('route.profileLine.a11y', { name })}
          maxFontSizeMultiplier={2}
          style={styles.text}
          testID="route-profile-name"
        >
          {t('route.profileLine.label', { name })}
        </Text>
        <FocusPressable
          accessibilityRole="button"
          accessibilityLabel={t('route.profileLine.changeA11y')}
          accessibilityHint={t('route.profileLine.changeHint')}
          onPress={() => push('/profile')}
          style={styles.change}
          testID="route-profile-change"
        >
          <Text maxFontSizeMultiplier={2} style={styles.changeText}>
            {t('route.profileLine.change')}
          </Text>
        </FocusPressable>
      </View>
      {unsupported ? (
        <Text maxFontSizeMultiplier={2} style={styles.note} testID="route-profile-unsupported">
          {t('route.profileLine.unsupported', {
            name: t(`profile.options.${routeProfile}.name`).toLocaleLowerCase('tr-TR'),
          })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[2] },
  note: { ...typography.note, color: colors.text.secondary },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  text: { ...typography.label, flexShrink: 1, color: colors.text.primary },
  change: {
    minHeight: minTarget,
    minWidth: minTarget,
    justifyContent: 'center',
    paddingHorizontal: space[2],
  },
  changeText: { ...typography.label, color: colors.text.link, textDecorationLine: 'underline' },
});
