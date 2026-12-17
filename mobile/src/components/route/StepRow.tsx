import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { StairsMark } from '@/components/route/StairsMark';
import { formatDistance } from '@/points/distance';
import { buildStepA11yText, buildStepText } from '@/route/step-text';
import type { RouteStep } from '@/route/types';
import { colors, space, typography } from '@/theme/tokens';

interface StepRowProps {
  step: RouteStep;
  /** 1 tabanlı sıra ve toplam; ekran okuyucu "Adım 2 / 6: ..." okur. */
  index: number;
  total: number;
  testID?: string;
}

// Tek adım: numara + metin + mesafe. Merdivenli adım şekil (üçgen) ve "Uyarı" metniyle işaretlenir.
export function StepRow({ step, index, total, testID }: StepRowProps) {
  const { t } = useTranslation();
  const text = buildStepText(step, t);
  const spoken = buildStepA11yText(step, t);
  const showDistance = step.distance_m > 0;
  const distance = showDistance ? formatDistance(step.distance_m, t) : null;
  const distanceSpoken = showDistance ? formatDistance(step.distance_m, t, true) : null;
  return (
    <View
      accessible
      accessibilityLabel={t('route.steps.stepOf', { n: index, total, text: spoken })}
      style={styles.row}
      testID={testID}
    >
      <View style={styles.badge}>
        <Text maxFontSizeMultiplier={2} style={styles.badgeText}>
          {index}
        </Text>
      </View>
      <View style={styles.body}>
        <Text maxFontSizeMultiplier={2} style={styles.text}>
          {text}
        </Text>
        {distance ? (
          <Text
            maxFontSizeMultiplier={2}
            style={styles.distance}
            accessibilityLabel={distanceSpoken ?? undefined}
          >
            {distance}
          </Text>
        ) : null}
      </View>
      {step.is_steps ? <StairsMark /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[3],
    paddingVertical: space[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
  },
  badge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.inverse,
  },
  badgeText: { ...typography.label, color: colors.icon.onAction },
  body: { flex: 1 },
  text: { ...typography.body, color: colors.text.primary },
  distance: { ...typography.note, color: colors.text.secondary },
});
