import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { useOpenSignIn } from '@/auth/useOpenSignIn';
import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { ProfileOptionList } from '@/components/profile/ProfileOptionList';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useProfile } from '@/profile/ProfileProvider';
import { colors, space, typography } from '@/theme/tokens';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const { profile, setProfile } = useProfile();
  const openSignIn = useOpenSignIn();
  const { user, isLoading } = useAuth();
  const signedIn = !!user;
  const title = signedIn ? (user.email ?? t('profile.accountRow')) : t('profile.login');
  const description = signedIn ? t('profile.accountRow') : t('profile.loginDescription');
  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title={t('profile.title')} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={2} style={styles.section}>
          {t('profile.routeProfile')}
        </Text>
        <ProfileOptionList value={profile} onChange={setProfile} />
        <Text maxFontSizeMultiplier={2} style={styles.note}>
          {t('profile.storedNote')}
        </Text>
        <Text accessibilityRole="header" maxFontSizeMultiplier={2} style={styles.section}>
          {t('profile.account')}
        </Text>
        <FocusPressable
          accessibilityRole="button"
          accessibilityLabel={isLoading ? t('profile.accountLoading') : `${title}, ${description}`}
          accessibilityHint={signedIn ? t('profile.accountHint') : t('profile.loginHint')}
          accessibilityState={{ disabled: isLoading, busy: isLoading }}
          disabled={isLoading}
          onPress={openSignIn}
          style={styles.loginRow}
          testID="profile-login"
        >
          <View style={styles.loginText}>
            <Text maxFontSizeMultiplier={2} style={styles.loginTitle}>
              {isLoading ? t('profile.accountLoading') : title}
            </Text>
            {!isLoading && (
              <Text maxFontSizeMultiplier={2} style={styles.loginDescription}>
                {description}
              </Text>
            )}
          </View>
          <MaterialIcon name="chevron_right" size={24} color={colors.icon.primary} />
        </FocusPressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  content: { paddingHorizontal: space[4], paddingBottom: space[5] },
  section: {
    ...typography.title,
    marginTop: space[4],
    color: colors.text.primary,
  },
  note: { ...typography.note, marginTop: space[3], color: colors.text.secondary },
  loginRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    marginTop: space[2],
    paddingVertical: space[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
  },
  loginText: { flex: 1 },
  loginTitle: { ...typography.label, fontSize: 16, color: colors.text.primary },
  loginDescription: { ...typography.note, color: colors.text.secondary },
});
