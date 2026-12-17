import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { normalizeEmail, validateEmail } from '@/auth/validation';
import { ActionButton } from '@/components/ActionButton';
import { AuthHeader } from '@/components/auth/AuthHeader';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { PrimaryButton } from '@/components/auth/PrimaryButton';
import { StatusBanner } from '@/components/auth/StatusBanner';
import { colors, space, typography } from '@/theme/tokens';

// Figma D4 (Hesap · sıfırlama gönderildi) ve gönderim öncesi e-posta formu.
export default function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { resetPassword } = useAuth();

  const initialEmail = typeof params.email === 'string' ? params.email : '';
  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const [statusTick, setStatusTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const handleBackToSignIn = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/auth/sign-in');
    }
  }, [router]);

  const handleSend = useCallback(async () => {
    const emailErrKey = validateEmail(email);
    setEmailError(emailErrKey ? t(emailErrKey) : null);
    if (emailErrKey) return;

    setSubmitting(true);
    setBannerError(null);
    const cleaned = normalizeEmail(email);
    const result = await resetPassword(cleaned);
    setSubmitting(false);

    if (!result.ok) {
      setBannerError(t(result.errorKey ?? 'auth.errors.unknown'));
      setStatusTick((n) => n + 1);
      return;
    }

    setSentEmail(cleaned);
    setStatusTick((n) => n + 1);
  }, [email, resetPassword, t]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <AuthHeader title={t('auth.forgot.title')} mode="back" onDismiss={handleBackToSignIn} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {bannerError ? (
            <StatusBanner
              variant="error"
              message={bannerError}
              announceTick={statusTick}
              testID="forgot-error-banner"
            />
          ) : sentEmail ? (
            <StatusBanner
              variant="success"
              message={t('auth.forgot.sentBanner', { email: sentEmail })}
              announceTick={statusTick}
              testID="forgot-success-banner"
            />
          ) : (
            <Text maxFontSizeMultiplier={2} style={styles.intro}>
              {t('auth.forgot.intro')}
            </Text>
          )}

          <AuthTextField
            label={t('auth.fields.emailLabel')}
            icon="mail"
            value={email}
            onChangeText={(next) => {
              setEmail(next);
              if (emailError) setEmailError(null);
            }}
            placeholder={t('auth.fields.emailPlaceholder')}
            errorText={emailError}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="done"
            onSubmitEditing={() => void handleSend()}
            editable={!submitting}
            testID="forgot-email"
            errorTestID="forgot-email-error"
          />

          {sentEmail ? (
            <Text maxFontSizeMultiplier={2} style={styles.spamNote} testID="forgot-spam-note">
              {t('auth.forgot.spamNote')}
            </Text>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          {sentEmail ? (
            <>
              <PrimaryButton
                label={t('auth.forgot.backToSignIn')}
                onPress={handleBackToSignIn}
                testID="forgot-back-to-sign-in"
              />
              <ActionButton
                label={submitting ? t('auth.forgot.resending') : t('auth.forgot.resend')}
                onPress={() => void handleSend()}
                busy={submitting}
                testID="forgot-resend"
              />
            </>
          ) : (
            <PrimaryButton
              label={submitting ? t('auth.forgot.submitting') : t('auth.forgot.submit')}
              onPress={() => void handleSend()}
              busy={submitting}
              testID="forgot-submit"
            />
          )}
        </View>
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
  intro: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.secondary,
  },
  spamNote: {
    ...typography.note,
    color: colors.text.secondary,
  },
  footer: {
    padding: space[4],
    gap: space[3],
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
});
