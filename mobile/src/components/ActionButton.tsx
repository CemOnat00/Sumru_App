import { StyleSheet, Text } from 'react-native';

import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import { colors, radius, size, space, stroke, typography } from '@/theme/tokens';

interface ActionButtonProps {
  label: string;
  hint?: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
}

// Çerçeveli düğme (Figma A1 / D1-D4 ikincil düğme). En az 48 pt yüksek; büyük yazıda metin sarılır, kutu büyür.
export function ActionButton({
  label,
  hint,
  icon,
  onPress,
  disabled = false,
  busy = false,
  testID,
}: ActionButtonProps) {
  const isDisabled = disabled || busy;
  return (
    <FocusPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={isDisabled || busy ? { disabled: isDisabled, busy } : undefined}
      disabled={isDisabled}
      onPress={onPress}
      testID={testID}
      style={[styles.button, isDisabled ? styles.buttonDisabled : null]}
    >
      {icon ? <MaterialIcon name={icon} size={24} color={colors.icon.primary} /> : null}
      <Text maxFontSizeMultiplier={2} style={styles.label}>
        {label}
      </Text>
    </FocusPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: size.control,
    minWidth: size.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  // Devre dışı: soluk + kesikli çerçeve (yalnızca renk/saydamlıkla bilgi verilmez).
  buttonDisabled: {
    opacity: 0.6,
    borderStyle: 'dashed',
    borderColor: colors.border.default,
  },
  label: { ...typography.label, color: colors.text.primary, flexShrink: 1 },
});
