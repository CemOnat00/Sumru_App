import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { StairsMark } from '@/components/route/StairsMark';
import { buildStepA11yText, buildStepText } from '@/route/step-text';
import type { RouteStep } from '@/route/types';
import { colors, space, typography } from '@/theme/tokens';

// Numara rozeti yazı ölçeğiyle 1,5 katına kadar büyür; dairesel kutu taşmasın.
const BADGE_MAX_FONT_SCALE = 1.5;

interface StepRowProps {
  step: RouteStep;
  /** 1 tabanlı sıra ve toplam; ekran okuyucu "Adım 2, toplam 6: ..." okur. */
  index: number;
  total: number;
  testID?: string;
}

// Tek adım: numara + metin (mesafe cümlenin içinde). Merdivenli adım şekil (üçgen) ve "Uyarı" metniyle işaretlenir.
export function StepRow({ step, index, total, testID }: StepRowProps) {
  const { t } = useTranslation();
  const text = buildStepText(step, t);
  const spoken = buildStepA11yText(step, t);
  return (
    <View
      accessible
      accessibilityLabel={t('route.steps.stepOf', { n: index, total, text: spoken })}
      style={styles.row}
      testID={testID}
    >
      <View style={styles.badge}>
        <Text maxFontSizeMultiplier={BADGE_MAX_FONT_SCALE} style={styles.badgeText}>
          {index}
        </Text>
      </View>
      <View style={styles.body}>
        {/* Mesafe adım cümlesinin içindedir; ayrıca yazılmaz (çift okuma olmasın). */}
        <Text maxFontSizeMultiplier={2} style={styles.text}>
          {text}
        </Text>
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
  // İki haneli numara sığsın: sabit genişlik yok, en az 32 + yatay dolgu; yuvarlak uçlu hap.
  badge: {
    minWidth: 32,
    minHeight: 32,
    paddingHorizontal: space[2],
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.inverse,
  },
  badgeText: { ...typography.label, color: colors.icon.onAction },
  body: { flex: 1 },
  text: { ...typography.body, color: colors.text.primary },
});
