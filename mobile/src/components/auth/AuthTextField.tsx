import { useCallback, useRef, useState, type Ref } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  View,
} from 'react-native';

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
  | 'submitBehavior'
  | 'textContentType'
  | 'value'
> {
  label: string;
  icon: IconName;
  onChangeText: (value: string) => void;
  helperText?: string;
  errorText?: string | null;
  /** Gönderim hatasında ilk hatalı alana odak vermek ve "sonraki" tuşuyla geçmek için. */
  ref?: Ref<TextInputInstance>;
  testID?: string;
  errorTestID?: string;
}

// Figma Metin alanı (D1-D4): üstte etiket, sol ikonlu kutu, altta bilgi veya kırmızı hata satırı.
// Erişilebilirlik: görünen etiket ekran okuyucudan gizlenir (alan adını TextInput okur, iki kez
// okunmaz). Hata varken metin etiketin SONUNA eklenir (görünen ad başta kalır, WCAG 2.5.3);
// ipucu yalnızca yardım metni içindir (çoğu kullanıcı ipuçlarını kapalı tutar).
export function AuthTextField({
  label,
  icon,
  value,
  onChangeText,
  helperText,
  errorText,
  ref,
  testID,
  errorTestID,
  editable = true,
  ...inputProps
}: AuthTextFieldProps) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInputInstance | null>(null);
  const hasError = Boolean(errorText);

  const setRefs = useCallback(
    (node: TextInputInstance | null) => {
      inputRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) (ref as { current: TextInputInstance | null }).current = node;
    },
    [ref],
  );

  return (
    <View style={styles.field}>
      <Text
        maxFontSizeMultiplier={2}
        style={styles.label}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {label}
      </Text>
      {/* Kutunun tamamı (boşluk ve ikon dahil) dokununca alanı odaklar; erişilebilirlik ağacında
          ayrı öğe olmaz, alanı TextInput temsil eder. */}
      <Pressable
        accessible={false}
        onPress={() => inputRef.current?.focus()}
        disabled={!editable}
        style={[
          styles.inputBox,
          focused ? styles.inputBoxFocused : null,
          hasError ? styles.inputBoxError : null,
          !editable ? styles.inputBoxDisabled : null,
        ]}
        testID={testID ? `${testID}-box` : undefined}
      >
        <MaterialIcon
          name={icon}
          size={20}
          // Figma D3: şifre alanı hatalıyken kilit ikonu gri kalır; e-posta ikonu kırmızıya döner.
          color={hasError && icon !== 'lock' ? colors.status.errorBorder : colors.icon.secondary}
        />
        <TextInput
          {...inputProps}
          ref={setRefs}
          value={value}
          onChangeText={onChangeText}
          editable={editable}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={hasError ? `${label}, ${errorText}` : label}
          accessibilityHint={hasError ? undefined : helperText}
          placeholderTextColor={colors.text.secondary}
          maxFontSizeMultiplier={2}
          style={styles.input}
          testID={testID}
        />
      </Pressable>
      {/* Android: canlı bölge kapsayıcısı hep bağlı (yeni bağlanan bölge okunmayabilir). */}
      <View accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}>
        {hasError ? (
          <View style={styles.metaRow} testID={errorTestID}>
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
  // Metin kutusu kutunun yüksekliğini doldurur: üst/alt boşluğa dokunuş da alana gider.
  input: {
    flex: 1,
    alignSelf: 'stretch',
    minHeight: size.control - stroke.strong * 2,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text.primary,
    paddingVertical: space[2],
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
