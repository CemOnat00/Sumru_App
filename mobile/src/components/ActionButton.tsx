import type { Ref } from 'react';
import { ActivityIndicator, StyleSheet, Text, type HostInstance } from 'react-native';

import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import { colors, radius, size, space, stroke, typography } from '@/theme/tokens';

interface ActionButtonProps {
  label: string;
  hint?: string;
  icon?: IconName;
  variant?: 'secondary' | 'primary';
  fullWidth?: boolean;
  /** Dar (yan yana iki sütun) yerleşimde yatay iç boşluk küçülür. */
  compact?: boolean;
  onPress: () => void;
  disabled?: boolean;
  // Yükleniyor: etiket korunur, tekrar basılamaz, ekran okuyucuya busy bildirilir.
  busy?: boolean;
  testID?: string;
  /** Ekran okuyucu odağı verilebilsin diye (React 19: düz prop). */
  ref?: Ref<HostInstance>;
}

// Düğme (Figma 6:65). En az 52 pt yüksek; büyük yazıda metin sarılır, kutu büyür.
export function ActionButton({
  label,
  hint,
  icon,
  variant = 'secondary',
  fullWidth = false,
  compact = false,
  onPress,
  disabled = false,
  busy = false,
  testID,
  ref,
}: ActionButtonProps) {
  const isPrimary = variant === 'primary';
  const isDisabled = disabled || busy;
  const contentColor = isPrimary ? colors.text.onAction : colors.text.primary;

  return (
    <FocusPressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={isDisabled ? { disabled: isDisabled, busy } : undefined}
      disabled={isDisabled}
      onPress={onPress}
      testID={testID}
      style={[
        styles.button,
        isPrimary ? styles.primary : styles.secondary,
        fullWidth ? styles.fullWidth : null,
        compact ? styles.compact : null,
        disabled && !busy ? styles.disabled : null,
        disabled && !busy && !isPrimary ? styles.disabledSecondary : null,
      ]}
    >
      {busy ? (
        <ActivityIndicator
          size="small"
          color={contentColor}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : icon ? (
        <MaterialIcon name={icon} size={24} color={contentColor} />
      ) : null}
      <Text maxFontSizeMultiplier={2} style={[styles.label, { color: contentColor }]}>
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
    paddingVertical: space[3],
    borderRadius: radius.md,
  },
  secondary: {
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  primary: {
    backgroundColor: colors.action.primary,
  },
  fullWidth: {
    width: '100%',
  },
  compact: {
    paddingHorizontal: space[2],
  },
  disabled: {
    opacity: 0.6,
  },
  // Devre dışı ikincil düğme: soluk + kesikli çerçeve (yalnızca renk/saydamlıkla bilgi verilmez).
  disabledSecondary: {
    borderStyle: 'dashed',
    borderColor: colors.border.default,
  },
  label: { ...typography.button, flexShrink: 1, textAlign: 'center' },
});
