import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { PROFILE_ICON } from '@/components/profile/ProfileOptionList';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { useProfile } from '@/profile/ProfileProvider';
import { colors, minTarget, space, typography } from '@/theme/tokens';

// "Profil: Görme engelli · Değiştir". Kullanıcının seçtiği profili gösterir ve profil ekranına
// götürür; seçim henüz desteklenmiyorsa bunu ve gösterilen rotanın türünü altında yazar.
// Profil adı yazıyla verilir; simge yalnızca süstür.
export function RouteProfileLine() {
  const { t } = useTranslation();
  const { profile, routeProfile } = useProfile();
  const push = useGuardedPush();
  const name = t(`profile.options.${profile}.name`);
  // Seçilen profil rotaya gitmiyorsa (yedek profil kullanılıyor) açıkça söylenir.
  const unsupported = profile !== routeProfile;
  const selected = t('route.profileLine.selected', { name });
  const note = t('route.profileLine.unsupported');
  return (
    <View style={styles.row} testID="route-profile-line">
      <MaterialIcon name={PROFILE_ICON[profile]} size={24} color={colors.icon.primary} />
      {unsupported ? (
        // Seçim ve not ekran okuyucuda tek öğedir ve "Değiştir"den önce okunur.
        <View
          accessible
          accessibilityLabel={`${selected}. ${note}`}
          style={styles.info}
          testID="route-profile-unsupported"
        >
          <Text maxFontSizeMultiplier={2} style={styles.text} testID="route-profile-name">
            {selected}
          </Text>
          <View style={styles.noteRow}>
            <MaterialIcon name="info" size={20} color={colors.icon.primary} />
            <Text maxFontSizeMultiplier={2} style={styles.note}>
              {note}
            </Text>
          </View>
        </View>
      ) : (
        <Text
          accessible
          accessibilityLabel={t('route.profileLine.a11y', { name })}
          maxFontSizeMultiplier={2}
          style={styles.text}
          testID="route-profile-name"
        >
          {t('route.profileLine.label', { name })}
        </Text>
      )}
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
  );
}

const styles = StyleSheet.create({
  info: { flexShrink: 1, gap: space[1] },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[1] },
  note: { ...typography.note, flexShrink: 1, color: colors.text.primary },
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
