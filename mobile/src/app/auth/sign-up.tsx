import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import {
  normalizeEmail,
  validateConfirmPassword,
  validateEmail,
  validateNewPassword,
} from '@/auth/validation';
import { AuthHeader } from '@/components/auth/AuthHeader';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { PrimaryButton, TextLinkButton } from '@/components/auth/PrimaryButton';
import { StatusBanner } from '@/components/auth/StatusBanner';
import { colors, space } from '@/theme/tokens';

// Figma D3 (Hesap · oluştur): e-posta, şifre, şifre (tekrar) ve alan altı doğrulama hataları.
export default function SignUpScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { signUp } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [statusTick, setStatusTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const handleGoToSignIn = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/auth/sign-in');
    }
  }, [router]);

  const handleSubmit = useCallback(async () => {
    const emailErrKey = validateEmail(email);
    const passErrKey = validateNewPassword(password);
    const confirmErrKey = validateConfirmPassword(password, confirmPassword);

    setEmailError(emailErrKey ? t(emailErrKey) : null);
    setPasswordError(passErrKey ? t(passErrKey) : null);
    setConfirmError(confirmErrKey ? t(confirmErrKey) : null);
    if (emailErrKey || passErrKey || confirmErrKey) return;

    setSubmitting(true);
    setBannerError(null);
    const result = await signUp(email, password);
    setSubmitting(false);

    if (!result.ok) {
      if (result.errorKey === 'auth.errors.weakPassword') {
        setPasswordError(t(result.errorKey));
      } else {
        setBannerError(t(result.errorKey ?? 'auth.errors.unknown'));
        setStatusTick((n) => n + 1);
      }
      return;
    }

    if (result.needsEmailConfirmation) {
      setConfirmationEmail(normalizeEmail(email));
      setStatusTick((n) => n + 1);
      return;
    }

    router.replace('/');
  }, [email, password, confirmPassword, signUp, t, router]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <AuthHeader title={t('auth.signUp.title')} mode="back" onDismiss={handleGoToSignIn} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {confirmationEmail ? (
            <StatusBanner
              variant="success"
              message={t('auth.signUp.confirmationSent', { email: confirmationEmail })}
              announceTick={statusTick}
              testID="sign-up-confirmation-banner"
            />
          ) : bannerError ? (
            <StatusBanner
              variant="error"
              message={bannerError}
              announceTick={statusTick}
              testID="sign-up-error-banner"
            />
          ) : (
            <Text maxFontSizeMultiplier={2} style={styles.intro}>
              {t('auth.signUp.intro')}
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
            returnKeyType="next"
            editable={!submitting && !confirmationEmail}
            testID="sign-up-email"
            errorTestID="sign-up-email-error"
          />

          <AuthTextField
            label={t('auth.fields.passwordLabel')}
            icon="lock"
            value={password}
            onChangeText={(next) => {
              setPassword(next);
              if (passwordError) setPasswordError(null);
            }}
            placeholder={t('auth.fields.passwordPlaceholder')}
            errorText={passwordError}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="password-new"
            textContentType="newPassword"
            returnKeyType="next"
            editable={!submitting && !confirmationEmail}
            testID="sign-up-password"
            errorTestID="sign-up-password-error"
          />

          <AuthTextField
            label={t('auth.fields.confirmPasswordLabel')}
            icon="lock"
            value={confirmPassword}
            onChangeText={(next) => {
              setConfirmPassword(next);
              if (confirmError) setConfirmError(null);
            }}
            placeholder={t('auth.fields.confirmPasswordPlaceholder')}
            errorText={confirmError}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="password-new"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={() => void handleSubmit()}
            editable={!submitting && !confirmationEmail}
            testID="sign-up-confirm-password"
            errorTestID="sign-up-confirm-password-error"
          />
        </ScrollView>

        <View style={styles.footer}>
          {confirmationEmail ? (
            <PrimaryButton
              label={t('auth.forgot.backToSignIn')}
              onPress={handleGoToSignIn}
              testID="sign-up-back-to-sign-in"
            />
          ) : (
            <>
              <PrimaryButton
                label={submitting ? t('auth.signUp.submitting') : t('auth.signUp.submit')}
                onPress={() => void handleSubmit()}
                busy={submitting}
                testID="sign-up-submit"
              />
              <TextLinkButton
                label={t('auth.signUp.alreadyHaveAccount')}
                hint={t('auth.signUp.alreadyHaveAccountHint')}
                onPress={handleGoToSignIn}
                testID="sign-up-already-have-account"
              />
            </>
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
  footer: {
    padding: space[4],
    gap: space[3],
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
});
