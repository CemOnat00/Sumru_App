import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, type TextInputInstance } from 'react-native';

import { useDelayedAnnounce } from '@/a11y/announce';
import { useAuth } from '@/auth/AuthContext';
import { takeHandoffEmail } from '@/auth/email-handoff';
import { normalizeEmail, validateEmail } from '@/auth/validation';
import { ActionButton } from '@/components/ActionButton';
import { AuthFormLayout } from '@/components/auth/AuthFormLayout';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { PrimaryButton } from '@/components/auth/PrimaryButton';
import { StatusBanner } from '@/components/StatusBanner';
import { useMountedRef } from '@/lib/use-mounted-ref';
import { colors, typography } from '@/theme/tokens';

// Figma D4 (Hesap · sıfırlama gönderildi) ve gönderim öncesi e-posta formu.
export default function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { resetPassword } = useAuth();
  const mounted = useMountedRef();

  // Giriş ekranında yazılan e-posta bellekten bir kez alınır (URL'ye konmaz).
  const [email, setEmail] = useState(takeHandoffEmail);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const [statusTick, setStatusTick] = useState(0);
  const [fieldErrorTick, setFieldErrorTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const emailRef = useRef<TextInputInstance>(null);

  useDelayedAnnounce(emailError, fieldErrorTick);

  const handleBackToSignIn = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/auth/sign-in');
    }
  }, [router]);

  const handleSend = useCallback(async () => {
    if (submittingRef.current) return;
    setBannerError(null);

    const emailErrKey = validateEmail(email);
    const emailMsg = emailErrKey ? t(emailErrKey) : null;
    setEmailError(emailMsg);
    if (emailMsg) {
      emailRef.current?.focus();
      setFieldErrorTick((n) => n + 1);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const cleaned = normalizeEmail(email);
    const result = await resetPassword(cleaned);
    submittingRef.current = false;
    if (!mounted.current) return;
    setSubmitting(false);

    if (!result.ok) {
      setBannerError(t(result.errorKey ?? 'auth.errors.unknown'));
      setStatusTick((n) => n + 1);
      return;
    }

    setSentEmail(cleaned);
    setStatusTick((n) => n + 1);
  }, [email, resetPassword, t, mounted]);

  const bannerMessage =
    bannerError ?? (sentEmail ? t('auth.forgot.sentBanner', { email: sentEmail }) : null);

  return (
    <AuthFormLayout
      title={t('auth.forgot.title')}
      headerMode="back"
      onDismiss={handleBackToSignIn}
      scrollToTopTick={statusTick}
      footer={
        sentEmail ? (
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
        )
      }
    >
      <StatusBanner
        variant={bannerError ? 'error' : 'success'}
        message={bannerMessage}
        announceTick={statusTick}
        testID={bannerError ? 'forgot-error-banner' : 'forgot-success-banner'}
      />
      {bannerMessage ? null : (
        <Text maxFontSizeMultiplier={2} style={styles.intro}>
          {t('auth.forgot.intro')}
        </Text>
      )}

      <AuthTextField
        ref={emailRef}
        label={t('auth.fields.emailLabel')}
        icon="mail"
        value={email}
        onChangeText={(next) => {
          setEmail(next);
          if (emailError) setEmailError(null);
          // Gönderilen adres değiştirildiyse eski "gönderildi" şeridi artık doğru değil.
          if (sentEmail && normalizeEmail(next) !== sentEmail) setSentEmail(null);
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
    </AuthFormLayout>
  );
}

const styles = StyleSheet.create({
  intro: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.primary,
  },
  spamNote: {
    ...typography.note,
    color: colors.text.secondary,
  },
});
