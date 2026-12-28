import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useFocusOnMount } from '@/a11y/focus';
import { ActionButton } from '@/components/ActionButton';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { SampleDataNotice } from '@/components/SampleDataNotice';
import { ScreenHeader } from '@/components/ScreenHeader';
import { isFixtureSource } from '@/config/data-source';
import { colors, space, stroke, typography } from '@/theme/tokens';

interface SuccessViewProps {
  onBackToMap: () => void;
  onAddAnother: () => void;
}

// E5: başarı. Nokta "onay bekliyor" durumunda; haritadaki durum terimiyle (points.status.pending) anlatılır.
export function SuccessView({ onBackToMap, onAddAnother }: SuccessViewProps) {
  const { t } = useTranslation();
  const headingRef = useFocusOnMount();
  // Örnek veri modunda hiçbir şey gönderilmez: "gönderildi" denmez, başarı ikonu gösterilmez.
  const fixture = isFixtureSource();
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader
        title={t('points.add.title')}
        mode="close"
        onBack={onBackToMap}
        bordered
        autoFocus={false}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <MaterialIcon
          name={fixture ? 'info' : 'check_circle'}
          size={56}
          color={fixture ? colors.status.infoBorder : colors.status.successBorder}
        />
        <Text
          ref={headingRef}
          accessibilityRole="header"
          maxFontSizeMultiplier={2}
          style={styles.heroTitle}
          testID="add-point-success-title"
        >
          {t(fixture ? 'points.add.sampleData.successTitle' : 'points.add.success.title')}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.bodyText} testID="add-point-success-body">
          {fixture
            ? t('points.add.sampleData.successBody')
            : t('points.add.success.body', { status: t('points.status.pending') })}
        </Text>
        <SampleDataNotice text={t('points.add.sampleData.notice')} />
      </ScrollView>
      <View style={styles.footerActions}>
        <ActionButton
          variant="primary"
          fullWidth
          icon="map"
          label={t('points.add.success.backToMap')}
          hint={t('points.add.success.backToMapHint')}
          onPress={onBackToMap}
          testID="add-point-back-to-map"
        />
        <ActionButton
          variant="secondary"
          fullWidth
          icon="add_location_alt"
          label={t('points.add.success.addAnother')}
          hint={t('points.add.success.addAnotherHint')}
          onPress={onAddAnother}
          testID="add-point-add-another"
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
