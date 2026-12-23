import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useFocusOnMount } from '@/a11y/focus';
import { colors, radius, space, stroke, typography } from '@/theme/tokens';

interface StepProgressProps {
  current: number;
  total: number;
  label: string;
  testID?: string;
  /** Adım değişince ekran okuyucu odağı bu satıra gelir (varsayılan açık). */
  autoFocus?: boolean;
}

// Adım ilerleme çubuğu (Figma E1–E4, E6). Görünür metin + parçalı çubuk + ekran okuyucu rolü.
export function StepProgress({
  current,
  total,
  label,
  testID,
  autoFocus = true,
}: StepProgressProps) {
  const { t } = useTranslation();
  const ref = useFocusOnMount(autoFocus);
  const visibleText = t('points.add.stepProgress', { current, total, label });
  const a11yLabel = t('points.add.stepProgressA11y', { current, total, label });

  return (
    <View
      ref={ref}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={a11yLabel}
      accessibilityValue={{ min: 1, max: total, now: current }}
      style={styles.container}
      testID={testID}
    >
      <Text maxFontSizeMultiplier={2} style={styles.text}>
        {visibleText}
      </Text>
      <View style={styles.bar} accessible={false}>
        {Array.from({ length: total }, (_, idx) => {
          const filled = idx < current;
          return (
            <View
              key={idx}
              style={[styles.segment, filled ? styles.segmentFilled : styles.segmentRemaining]}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
    width: '100%',
  },
  text: {
    ...typography.label,
    color: colors.text.secondary,
  },
  bar: {
    flexDirection: 'row',
    gap: space[1],
    width: '100%',
  },
  segment: {
    flex: 1,
    height: 6,
    borderRadius: radius.sm,
  },
  segmentFilled: {
    backgroundColor: colors.action.primary,
  },
  segmentRemaining: {
    backgroundColor: colors.bg.subtle,
    borderWidth: stroke.default,
    borderColor: colors.border.default,
  },
});
