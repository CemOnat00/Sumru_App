import { StyleSheet, Text, View } from 'react-native';

import { FocusPressable } from '@/components/FocusPressable';
import { colors, radius, space, stroke, typography } from '@/theme/tokens';

interface RadioCardProps {
  name: string;
  description: string;
  checked: boolean;
  /** true ise seçilemez; nedeni description içinde yazılıdır (renge dayanmaz). */
  disabled?: boolean;
  /** Ekran okuyucu etiketi (ad, açıklama, varsa kullanılamıyor). */
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress: () => void;
  testID?: string;
}

// Tek seçimli kart (Figma C2): radyo dairesi + kalın kenarlık; seçim `checked` ile de verilir.
export function RadioCard({
  name,
  description,
  checked,
  disabled,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  testID,
}: RadioCardProps) {
  return (
    <FocusPressable
      accessibilityRole="radio"
      accessibilityState={{ checked, disabled: Boolean(disabled) }}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={disabled ? undefined : onPress}
      style={[styles.card, checked ? styles.checked : null, disabled ? styles.disabled : null]}
      testID={testID}
    >
      <View style={styles.text}>
        <Text maxFontSizeMultiplier={2} style={styles.name}>
          {name}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.description}>
          {description}
        </Text>
      </View>
      <View style={[styles.radio, disabled ? styles.radioDisabled : null]}>
        {checked ? <View style={styles.dot} /> : null}
      </View>
    </FocusPressable>
  );
}

const RADIO = 24;
const styles = StyleSheet.create({
  card: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    marginTop: space[3],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  checked: { borderColor: colors.action.primary, backgroundColor: colors.bg.selected },
  // Devre dışı: kesikli çizgi + soluk zemin; neden yazıyla da verilir.
  disabled: {
    borderStyle: 'dashed',
    borderColor: colors.border.default,
    backgroundColor: colors.bg.muted,
  },
  text: { flex: 1 },
  name: { ...typography.label, fontSize: 16, color: colors.text.primary },
  description: { ...typography.note, color: colors.text.secondary },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.surface,
  },
  radioDisabled: { borderColor: colors.border.default },
  dot: {
    width: RADIO / 2,
    height: RADIO / 2,
    borderRadius: RADIO / 4,
    backgroundColor: colors.border.strong,
  },
});
