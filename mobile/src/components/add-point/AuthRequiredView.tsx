import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useFocusOnMount } from '@/a11y/focus';
import { ActionButton } from '@/components/ActionButton';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { ScreenHeader } from '@/components/ScreenHeader';
import { colors, space, stroke, typography } from '@/theme/tokens';

interface AuthRequiredViewProps {
  onLogin: () => void;
  onCancel: () => void;
}

// E0: oturum yokken nokta eklenemez; giriş istenir.
export function AuthRequiredView({ onLogin, onCancel }: AuthRequiredViewProps) {
  const { t } = useTranslation();
  const headingRef = useFocusOnMount();
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('points.add.title')} mode="close" bordered autoFocus={false} />
      <ScrollView contentContainerStyle={styles.content}>
        <MaterialIcon name="person" size={56} color={colors.icon.primary} />
        <Text
          ref={headingRef}
          accessibilityRole="header"
          maxFontSizeMultiplier={2}
          style={styles.heroTitle}
          testID="add-point-auth-title"
        >
          {t('points.add.auth.title')}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.bodyText}>
          {t('points.add.auth.body')}
        </Text>
      </ScrollView>
      <View style={styles.footerActions}>
        <ActionButton
          variant="primary"
          fullWidth
          label={t('points.add.auth.login')}
          hint={t('points.add.auth.loginHint')}
          onPress={onLogin}
          testID="add-point-login"
        />
        <ActionButton
          variant="secondary"
          fullWidth
          label={t('points.add.auth.cancel')}
          hint={t('points.add.auth.cancelHint')}
          onPress={onCancel}
          testID="add-point-cancel"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  content: {
    paddingHorizontal: space[4],
    paddingTop: space[6],
    paddingBottom: space[4],
    gap: space[3],
  },
  heroTitle: { ...typography.headingXl, color: colors.text.primary },
  bodyText: { ...typography.bodyL, color: colors.text.primary },
  footerActions: {
    gap: space[3],
    paddingHorizontal: space[4],
    paddingTop: space[3],
    paddingBottom: space[4],
    borderTopWidth: stroke.default,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
});
