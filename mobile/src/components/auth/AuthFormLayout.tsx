import { useEffect, useRef, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthHeader } from '@/components/auth/AuthHeader';
import { colors, space } from '@/theme/tokens';

// Bu yazı ölçeğinden itibaren (ör. 1.5x / 2x) alt düğmeler sabit çubuk yerine içerikle birlikte
// kayar: sabit çubuk + açık klavye küçük ekranda forma neredeyse yer bırakmıyordu.
export const INLINE_FOOTER_FONT_SCALE = 1.5;

interface AuthFormLayoutProps {
  title: string;
  headerMode: 'close' | 'back';
  onDismiss: () => void;
  children: ReactNode;
  footer: ReactNode;
  /** Değişince içerik başa kaydırılır (yeni durum şeridi görünür olsun). */
  scrollToTopTick?: number;
  testID?: string;
}

// D1-D4 hesap ekranlarının ortak iskeleti: başlık, klavyeden kaçan kaydırılabilir form, alt düğmeler.
export function AuthFormLayout({
  title,
  headerMode,
  onDismiss,
  children,
  footer,
  scrollToTopTick = 0,
  testID,
}: AuthFormLayoutProps) {
  const { fontScale } = useWindowDimensions();
  const inlineFooter = fontScale >= INLINE_FOOTER_FONT_SCALE;
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (scrollToTopTick === 0) return;
    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
  }, [scrollToTopTick]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen} testID={testID}>
      <AuthHeader title={title} mode={headerMode} onDismiss={onDismiss} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          testID="auth-form-scroll"
        >
          {children}
          {inlineFooter ? (
            <View style={styles.inlineFooter} testID="auth-footer-inline">
              {footer}
            </View>
          ) : null}
        </ScrollView>
        {inlineFooter ? null : (
          <View style={styles.footer} testID="auth-footer">
            {footer}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg.surface,
  },
  flex: {
    flex: 1,
  },
  body: {
    padding: space[4],
    gap: space[4],
  },
  inlineFooter: {
    gap: space[3],
    paddingTop: space[2],
  },
  footer: {
    padding: space[4],
    gap: space[3],
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
});
