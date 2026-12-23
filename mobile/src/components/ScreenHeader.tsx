import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { type HostInstance, StyleSheet, Text, View } from 'react-native';

import { FOCUS_DELAY_MS, focusNode } from '@/a11y/focus';
import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { colors, minTarget, space, stroke } from '@/theme/tokens';

interface ScreenHeaderProps {
  title: string;
  mode?: 'back' | 'close';
  onBack?: () => void;
  disabled?: boolean;
  bordered?: boolean;
  /** false ise başlığa otomatik odak verilmez (odağı ekranın kendisi yönetir). */
  autoFocus?: boolean;
}

// Geri/Kapat düğmesi + erişilebilir başlık (Figma 9:142 / 9:147).
// Derin bağlantıyla açılıp geri gidecek ekran yoksa ana ekrana döner.
export function ScreenHeader({
  title,
  mode = 'back',
  onBack,
  disabled = false,
  bordered = false,
  autoFocus = true,
}: ScreenHeaderProps) {
  const { t } = useTranslation();
  const router = useRouter();
  // Ekran açılınca ekran okuyucu odağı başlığa gider (her odaklanmada, geri dönüşte de).
  const titleRef = useRef<HostInstance>(null);
  useFocusEffect(
    useCallback(() => {
      if (!autoFocus) return;
      const id = setTimeout(() => focusNode(titleRef.current), FOCUS_DELAY_MS);
      return () => clearTimeout(id);
    }, [autoFocus]),
  );
  const handlePress = () => {
    if (disabled) return;
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };
  const isClose = mode === 'close';
  return (
    <View style={[styles.row, bordered ? styles.bordered : null]}>
      <FocusPressable
        accessibilityRole="button"
        accessibilityLabel={isClose ? t('common.close') : t('common.back')}
        accessibilityHint={isClose ? t('common.closeHint') : t('common.backHint')}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={handlePress}
        style={styles.back}
        testID="screen-back"
      >
        <MaterialIcon
          name={isClose ? 'close' : 'arrow_back'}
          size={24}
          color={colors.icon.primary}
        />
      </FocusPressable>
      <Text
        ref={titleRef}
        accessibilityRole="header"
        maxFontSizeMultiplier={2}
        style={styles.title}
        testID="screen-title"
      >
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
    minHeight: 56,
    paddingLeft: space[1],
    paddingRight: space[4],
    paddingVertical: space[1],
    backgroundColor: colors.bg.surface,
  },
  bordered: {
    borderBottomWidth: stroke.default,
    borderBottomColor: colors.border.subtle,
  },
  back: { width: minTarget, height: minTarget, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.text.primary },
});
