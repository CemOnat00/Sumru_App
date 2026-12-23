import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { PointTypeSelector } from '@/components/add-point/PointTypeSelector';
import { StepProgress } from '@/components/add-point/StepProgress';
import { SampleDataNotice } from '@/components/SampleDataNotice';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatusBanner } from '@/components/StatusBanner';
import type { AccessibilityPointType } from '@/points/types';
import { colors, space, stroke, typography } from '@/theme/tokens';

interface TypeStepProps {
  value: AccessibilityPointType | null;
  onChange: (next: AccessibilityPointType) => void;
  onBack: () => void;
  onContinue: (type: AccessibilityPointType) => void;
  announce: (message: string) => void;
}

// E2: nokta türü (Adım 2 / 4).
export function TypeStep({ value, onChange, onBack, onContinue, announce }: TypeStepProps) {
  const { t } = useTranslation();
  const [typeError, setTypeError] = useState<string | null>(null);

  const handleContinue = () => {
    if (!value) {
      const msg = t('points.add.type.required');
      setTypeError(msg);
      announce(msg);
      return;
    }
    setTypeError(null);
    onContinue(value);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader
        title={t('points.add.title')}
        mode="back"
        onBack={onBack}
        bordered
        autoFocus={false}
      />
      <ScrollView contentContainerStyle={styles.stepContent}>
        <StepProgress
          current={2}
          total={4}
          label={t('points.add.steps.type')}
          testID="add-point-step-2"
        />
        <SampleDataNotice text={t('points.add.sampleData.notice')} />
        <Text maxFontSizeMultiplier={2} style={styles.sectionTitle}>
          {t('points.add.type.title')}
        </Text>
        {/* Hep bağlı: Android canlı bölgesi sonradan gelen metni okusun. iOS duyurusu handleContinue'da. */}
        <StatusBanner variant="error" message={typeError} testID="add-point-type-error" />
        <PointTypeSelector
          value={value}
          onChange={(next) => {
            onChange(next);
            setTypeError(null);
          }}
        />
      </ScrollView>
      <View style={styles.footerActions}>
        <ActionButton
          variant="primary"
          fullWidth
          label={t('points.add.type.continue')}
          hint={t('points.add.type.continueHint')}
          onPress={handleContinue}
          testID="add-point-type-continue"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  sectionTitle: { ...typography.title, color: colors.text.primary },
  stepContent: { padding: space[4], gap: space[4] },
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
