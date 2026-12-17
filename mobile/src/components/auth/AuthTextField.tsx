import { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import { colors, radius, size, space, stroke, typography } from '@/theme/tokens';

interface AuthTextFieldProps extends Pick<
  TextInputProps,
  | 'autoCapitalize'
  | 'autoComplete'
  | 'autoCorrect'
  | 'editable'
  | 'keyboardType'
  | 'onSubmitEditing'
  | 'placeholder'
  | 'returnKeyType'
  | 'secureTextEntry'
  | 'textContentType'
  | 'value'
> {
  label: string;
  icon: IconName;
  onChangeText: (value: string) => void;
  helperText?: string;
  errorText?: string | null;
  testID?: string;
  errorTestID?: string;
}

// Figma Metin alanı (D1-D4): üstte etiket, sol ikonlu kutu, altta bilgi veya kırmızı hata satırı.
export function AuthTextField({
  label,
  icon,
  value,
  onChangeText,
  helperText,
  errorText,
  testID,
  errorTestID,
  editable = true,
  ...inputProps
}: AuthTextFieldProps) {
  const [focused, setFocused] = useState(false);
  const hasError = Boolean(errorText);

  return (
    <View style={styles.field}>
      <Text maxFontSizeMultiplier={2} style={styles.label}>
        {label}
      </Text>
      <View
        style={[
          styles.inputBox,
          focused ? styles.inputBoxFocused : null,
          hasError ? styles.inputBoxError : null,
          !editable ? styles.inputBoxDisabled : null,
        ]}
      >
        <MaterialIcon
          name={icon}
          size={20}
          color={hasError ? colors.status.errorBorder : colors.icon.secondary}
        />
        <TextInput
          {...inputProps}
          value={value}
          onChangeText={onChangeText}
          editable={editable}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={label}
          accessibilityHint={errorText ?? helperText}
          placeholderTextColor={colors.text.secondary}
          maxFontSizeMultiplier={2}
          style={styles.input}
          testID={testID}
        />
      </View>
      {hasError ? (
        <View
          style={styles.metaRow}
          accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}
          testID={errorTestID}
        >
          <View style={styles.metaIcon}>
            <MaterialIcon name="error" size={18} color={colors.status.errorBorder} />
          </View>
          <Text maxFontSizeMultiplier={2} style={styles.errorText}>
            {errorText}
          </Text>
        </View>
      ) : helperText ? (
        <View style={styles.metaRow}>
          <View style={styles.metaIcon}>
            <MaterialIcon name="info" size={18} color={colors.icon.secondary} />
          </View>
          <Text maxFontSizeMultiplier={2} style={styles.helperText}>
            {helperText}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: space[2],
  },
  label: {
    ...typography.label,
    color: colors.text.primary,
  },
  inputBox: {
    minHeight: size.control,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  inputBoxFocused: {
    borderColor: colors.action.primary,
    outlineWidth: 3,
    outlineColor: colors.action.primary,
    outlineOffset: 1,
  },
  inputBoxError: {
    borderColor: colors.status.errorBorder,
  },
  inputBoxDisabled: {
    backgroundColor: colors.bg.subtle,
  },
  input: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text.primary,
    paddingVertical: 0,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[2],
  },
  metaIcon: {
    marginTop: 1,
  },
  helperText: {
    ...typography.note,
    color: colors.text.secondary,
    flex: 1,
  },
  errorText: {
    ...typography.note,
    color: colors.status.errorText,
    fontWeight: '600',
    flex: 1,
  },
});
