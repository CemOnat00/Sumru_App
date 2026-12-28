import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { FocusPressable } from '@/components/FocusPressable';
import { colors, minTarget, radius, size, space, typography } from '@/theme/tokens';

interface PrimaryButtonProps {
  label: string;
  hint?: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
}

// Figma birincil dolu mavi düğme (D1-D4): 7.95:1 kontrast (#ffffff / #0b4fa0), 52 pt yükseklik, klavye odak çizgisi.
export function PrimaryButton({
  label,
  hint,
  onPress,
  disabled = false,
  busy = false,
  testID,
}: PrimaryButtonProps) {
  const [focused, setFocused] = useState(false);
  const isDisabled = disabled || busy;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: isDisabled, busy }}
      disabled={isDisabled}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      testID={testID}
      style={({ pressed }) => [
        styles.primary,
        isDisabled ? styles.primaryDisabled : null,
        pressed && !isDisabled ? styles.primaryPressed : null,
        focused ? styles.focused : null,
      ]}
    >
      <Text maxFontSizeMultiplier={2} style={styles.primaryLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

interface TextLinkButtonProps {
  label: string;
  hint?: string;
  onPress: () => void;
  align?: 'left' | 'center';
  testID?: string;
}

// Figma metin bağlantı düğmesi ("Şifremi unuttum", "Zaten hesabım var"): en az 48 pt hedef.
export function TextLinkButton({
  label,
  hint,
  onPress,
  align = 'center',
  testID,
}: TextLinkButtonProps) {
  return (
    <FocusPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      testID={testID}
      style={[styles.link, align === 'left' ? styles.linkLeft : styles.linkCenter]}
    >
      <Text maxFontSizeMultiplier={2} style={styles.linkLabel}>
        {label}
      </Text>
    </FocusPressable>
  );
}

const styles = StyleSheet.create({
  primary: {
    minHeight: size.control,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderRadius: radius.md,
    backgroundColor: colors.action.primary,
  },
  primaryPressed: {
    backgroundColor: colors.action.primaryPressed,
  },
  primaryDisabled: {
    backgroundColor: colors.action.disabled,
  },
  focused: {
    outlineWidth: 4,
    outlineColor: colors.border.strong,
    outlineOffset: 2,
  },
  primaryLabel: {
    ...typography.label,
    color: colors.text.onAction,
    textAlign: 'center',
  },
  link: {
    minHeight: minTarget,
    minWidth: minTarget,
    justifyContent: 'center',
    paddingVertical: space[2],
    paddingHorizontal: space[2],
    borderRadius: radius.md,
  },
  linkLeft: {
    alignSelf: 'flex-start',
    paddingHorizontal: 0,
  },
  linkCenter: {
    width: '100%',
    alignItems: 'center',
  },
  linkLabel: {
    ...typography.label,
    color: colors.text.link,
  },
});
