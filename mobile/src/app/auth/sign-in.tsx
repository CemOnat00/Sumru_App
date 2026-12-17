import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { normalizeEmail, validateEmail, validateSignInPassword } from '@/auth/validation';
import { ActionButton } from '@/components/ActionButton';
import { AuthHeader } from '@/components/auth/AuthHeader';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { PrimaryButton, TextLinkButton } from '@/components/auth/PrimaryButton';
import { StatusBanner } from '@/components/auth/StatusBanner';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { colors, radius, space, stroke, typography } from '@/theme/tokens';

// Figma D1 (Hesap · giriş) ve D2 (Hesap · giriş hatası); oturum açıksa Hesabım / Çıkış yap görünümü.
export default function SignInScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const push = useGuardedPush();
  const { user, signIn, signOut } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [errorTick, setErrorTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const handleClose = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const handleSubmit = useCallback(async () => {
    const emailErrKey = validateEmail(email);
    const passErrKey = validateSignInPassword(password);
    setEmailError(emailErrKey ? t(emailErrKey) : null);
    setPasswordError(passErrKey ? t(passErrKey) : null);
    if (emailErrKey || passErrKey) return;

    setSubmitting(true);
    setBannerError(null);
    const result = await signIn(email, password);
    setSubmitting(false);

    if (!result.ok) {
      // D2: e-posta ve şifre değerleri korunur, üstte yüksek kontrastlı hata şeridi gösterilir.
      setBannerError(t(result.errorKey ?? 'auth.errors.unknown'));
      setErrorTick((n) => n + 1);
      return;
    }
    handleClose();
  }, [email, password, signIn, t, handleClose]);

  const handleSignOut = useCallback(async () => {
    setSubmitting(true);
    setBannerError(null);
    const result = await signOut();
    setSubmitting(false);
    if (!result.ok) {
      setBannerError(t(result.errorKey ?? 'auth.errors.unknown'));
      setErrorTick((n) => n + 1);
    }
  }, [signOut, t]);

  const handleForgotPassword = useCallback(() => {
    const cleaned = normalizeEmail(email);
    if (cleaned) {
      push(`/auth/forgot-password?email=${encodeURIComponent(cleaned)}`);
    } else {
      push('/auth/forgot-password');
    }
  }, [email, push]);

  const handleOpenSignUp = useCallback(() => {
    push('/auth/sign-up');
  }, [push]);

  if (user) {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
        <AuthHeader title={t('auth.account.title')} mode="close" onDismiss={handleClose} />
        <ScrollView contentContainerStyle={styles.body}>
          {bannerError ? (
            <StatusBanner
              variant="error"
              message={bannerError}
              announceTick={errorTick}
              testID="auth-error-banner"
            />
          ) : null}
          <View style={styles.accountCard} accessible>
            <Text maxFontSizeMultiplier={2} style={styles.accountLabel}>
              {t('auth.account.signedInAs')}
            </Text>
            <Text maxFontSizeMultiplier={2} style={styles.accountEmail} testID="account-email">
              {user.email ?? ''}
            </Text>
          </View>
          <Text maxFontSizeMultiplier={2} style={styles.intro}>
            {t('auth.account.info')}
          </Text>
        </ScrollView>
        <View style={styles.footer}>
          <ActionButton
            icon="logout"
            label={submitting ? t('auth.account.signingOut') : t('auth.account.signOut')}
            onPress={() => void handleSignOut()}
            busy={submitting}
            testID="auth-sign-out"
          />
          <PrimaryButton
            label={t('auth.account.backToMap')}
            onPress={handleClose}
            testID="auth-back-to-map"
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <AuthHeader title={t('auth.signIn.title')} mode="close" onDismiss={handleClose} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {bannerError ? (
            <StatusBanner
              variant="error"
              message={bannerError}
              announceTick={errorTick}
              testID="auth-error-banner"
            />
          ) : (
            <Text maxFontSizeMultiplier={2} style={styles.intro}>
              {t('auth.signIn.intro')}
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
            helperText={t('auth.fields.emailHelper')}
            errorText={emailError}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
            editable={!submitting}
            testID="sign-in-email"
            errorTestID="sign-in-email-error"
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
            autoComplete="password"
            textContentType="password"
            returnKeyType="done"
            onSubmitEditing={() => void handleSubmit()}
            editable={!submitting}
            testID="sign-in-password"
            errorTestID="sign-in-password-error"
          />

          <TextLinkButton
            label={t('auth.signIn.forgotLink')}
            hint={t('auth.signIn.forgotHint')}
            align="left"
            onPress={handleForgotPassword}
            testID="sign-in-forgot-link"
          />
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton
            label={submitting ? t('auth.signIn.submitting') : t('auth.signIn.submit')}
            onPress={() => void handleSubmit()}
            busy={submitting}
            testID="sign-in-submit"
          />
          <ActionButton
            label={t('auth.signIn.createAccount')}
            hint={t('auth.signIn.createAccountHint')}
            onPress={handleOpenSignUp}
            disabled={submitting}
            testID="sign-in-create-account"
          />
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
  accountCard: {
    padding: space[4],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.subtle,
    gap: space[1],
  },
  accountLabel: {
    ...typography.note,
    color: colors.text.secondary,
  },
  accountEmail: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    color: colors.text.primary,
  },
  footer: {
    padding: space[4],
    gap: space[3],
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
});
