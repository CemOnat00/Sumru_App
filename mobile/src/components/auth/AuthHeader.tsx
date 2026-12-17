import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { type HostInstance, StyleSheet, Text, View } from 'react-native';

import { FOCUS_DELAY_MS, focusNode } from '@/a11y/focus';
import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { colors, minTarget, radius, space } from '@/theme/tokens';

interface AuthHeaderProps {
  title: string;
  mode: 'close' | 'back';
  onDismiss?: () => void;
}

// D1-D4 üst çubuğu: sol kapat (✕) veya geri (←) düğmesi, kalın başlık ve ince alt ayırıcı.
export function AuthHeader({ title, mode, onDismiss }: AuthHeaderProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const titleRef = useRef<HostInstance>(null);

  useFocusEffect(
    useCallback(() => {
      const id = setTimeout(() => focusNode(titleRef.current), FOCUS_DELAY_MS);
      return () => clearTimeout(id);
    }, []),
  );

  const handleDismiss = useCallback(() => {
    if (onDismiss) {
      onDismiss();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [onDismiss, router]);

  const iconName = mode === 'close' ? 'close' : 'arrow_back';
  const actionLabel = mode === 'close' ? t('common.close') : t('common.back');
  const actionHint = mode === 'close' ? t('common.closeHint') : t('common.backHint');

  return (
    <View style={styles.row}>
      <FocusPressable
        accessibilityRole="button"
        accessibilityLabel={actionLabel}
        accessibilityHint={actionHint}
        onPress={handleDismiss}
        style={styles.action}
        testID={mode === 'close' ? 'auth-close' : 'auth-back'}
      >
        <MaterialIcon name={iconName} size={24} color={colors.icon.primary} />
      </FocusPressable>
      <Text
        ref={titleRef}
        accessibilityRole="header"
        maxFontSizeMultiplier={2}
        style={styles.title}
        testID="auth-title"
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
    gap: space[2],
    paddingHorizontal: space[2],
    paddingVertical: space[2],
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
  action: {
    width: minTarget,
    height: minTarget,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: colors.text.primary,
  },
});
