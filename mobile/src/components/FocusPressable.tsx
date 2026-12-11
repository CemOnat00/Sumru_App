import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors } from '@/theme/tokens';

interface FocusPressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
}

// Pressable + basılı (zemin değişir) ve odaklı (kalın dış çizgi; klavye/anahtar kontrolü) durum
// stilleri. Düzen kaymasın diye odak çizgisi border değil outline'dır.
export function FocusPressable({ style, onFocus, onBlur, ...rest }: FocusPressableProps) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      {...rest}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={({ pressed }) => [
        style,
        pressed ? styles.pressed : null,
        focused ? styles.focused : null,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  pressed: { backgroundColor: colors.border.subtle },
  focused: { outlineWidth: 4, outlineColor: colors.border.strong, outlineOffset: -4 },
});
