import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useFocusOnMount } from '@/a11y/focus';
import { ActionButton } from '@/components/ActionButton';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { ScreenHeader } from '@/components/ScreenHeader';
import { colors, space, stroke, typography } from '@/theme/tokens';

interface DraftPromptProps {
  onResume: () => void;
  onDiscard: () => void;
}

// Açılışta kaydedilmiş taslak varsa kullanıcıya sorulur; taslak kendiliğinden yüklenmez.
export function DraftPrompt({ onResume, onDiscard }: DraftPromptProps) {
  const { t } = useTranslation();
  const headingRef = useFocusOnMount();
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('points.add.title')} mode="close" bordered autoFocus={false} />
      <ScrollView contentContainerStyle={styles.content}>
        <MaterialIcon name="info" size={56} color={colors.icon.primary} />
        <Text
          ref={headingRef}
          accessibilityRole="header"
          maxFontSizeMultiplier={2}
          style={styles.heroTitle}
          testID="add-point-draft-title"
        >
          {t('points.add.draft.title')}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.bodyText}>
          {t('points.add.draft.body')}
        </Text>
      </ScrollView>
      <View style={styles.footerActions}>
        <ActionButton
          variant="primary"
          fullWidth
          label={t('points.add.draft.resume')}
          hint={t('points.add.draft.resumeHint')}
          onPress={onResume}
          testID="add-point-draft-resume"
        />
        <ActionButton
          variant="secondary"
          fullWidth
          label={t('points.add.draft.discard')}
          hint={t('points.add.draft.discardHint')}
          onPress={onDiscard}
          testID="add-point-draft-discard"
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
