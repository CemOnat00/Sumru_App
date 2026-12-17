import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, radius, size, space, typography } from '@/theme/tokens';

interface FormButtonProps {
  label: string;
  /** Ekran okuyucu etiketi; verilmezse label. Görünür metni içermelidir (WCAG 2.5.3). */
  accessibilityLabel?: string;
  hint?: string;
  variant: 'primary' | 'text';
  /** true ise basılamaz; nedeni ekranda yazıyla verilmelidir (renk tek başına bilgi taşımaz). */
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}

// Form eylemi: dolu (birincil) veya yalnızca metin (ikincil) düğme. En az 52 pt yüksek.
export function FormButton({
  label,
  accessibilityLabel,
  hint,
  variant,
  disabled,
  onPress,
  testID,
}: FormButtonProps) {
  const [focused, setFocused] = useState(false);
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: Boolean(disabled) }}
      onPress={disabled ? undefined : onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : null,
        primary && pressed ? styles.primaryPressed : null,
        !primary && pressed ? styles.textPressed : null,
        focused ? styles.focused : null,
        disabled ? styles.disabled : null,
      ]}
    >
      <Text
        maxFontSizeMultiplier={2}
        style={[styles.label, { color: primary ? colors.icon.onAction : colors.action.primary }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: size.control,
    minWidth: size.control,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: radius.md,
  },
  primary: { backgroundColor: colors.action.primary },
  primaryPressed: { backgroundColor: colors.action.primaryPressed },
  textPressed: { backgroundColor: colors.border.subtle },
  disabled: {
    opacity: 0.6,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.border.default,
  },
  focused: { outlineWidth: 4, outlineColor: colors.border.strong, outlineOffset: 2 },
  label: { ...typography.label, fontSize: 16, textAlign: 'center' },
});
