import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, type TextInputInstance } from 'react-native';

import { useDelayedAnnounce } from '@/a11y/announce';
import { useAuth } from '@/auth/AuthContext';
import {
  MIN_PASSWORD_LENGTH,
  normalizeEmail,
  validateConfirmPassword,
  validateEmail,
  validateNewPassword,
} from '@/auth/validation';
import { AuthFormLayout } from '@/components/auth/AuthFormLayout';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { PrimaryButton, TextLinkButton } from '@/components/auth/PrimaryButton';
import { StatusBanner } from '@/components/StatusBanner';
import { useMountedRef } from '@/lib/use-mounted-ref';
import { colors } from '@/theme/tokens';

// Figma D3 (Hesap · oluştur): e-posta, şifre, şifre (tekrar) ve alan altı doğrulama hataları.
export default function SignUpScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ from?: string }>();
  const { signUp } = useAuth();
  const mounted = useMountedRef();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [statusTick, setStatusTick] = useState(0);
  const [fieldErrorAnnouncement, setFieldErrorAnnouncement] = useState<string | null>(null);
  const [fieldErrorTick, setFieldErrorTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  useDelayedAnnounce(fieldErrorAnnouncement, fieldErrorTick);

  const handleGoToSignIn = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/auth/sign-in');
    }
  }, [router]);

  // Oturum açan kayıttan sonra kullanıcı hesap ekranlarına GİRMEDEN önceki ekrana döner
  // (sign-in ile aynı mantık; giriş ekranından gelindiyse o da kapatılır). Nokta ekleme/detay
  // akışından açılan giriş, kayıt sonrası o akışa geri döner.
  const handleDone = useCallback(() => {
    const depth = params.from === 'sign-in' ? 2 : 1;
    if (router.canDismiss()) {
      router.dismiss(depth);
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router, params.from]);

  const focusFirstError = useCallback((errors: [string | null, typeof emailRef][]) => {
    const first = errors.find(([message]) => message);
    if (!first) return false;
    first[1].current?.focus();
    setFieldErrorAnnouncement(first[0]);
    setFieldErrorTick((n) => n + 1);
    return true;
  }, []);

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current) return;
    setBannerError(null);

    const emailErrKey = validateEmail(email);
    const passErrKey = validateNewPassword(password);
    const confirmErrKey = validateConfirmPassword(password, confirmPassword);
    const emailMsg = emailErrKey ? t(emailErrKey) : null;
    const passMsg = passErrKey ? t(passErrKey, { min: MIN_PASSWORD_LENGTH }) : null;
    const confirmMsg = confirmErrKey ? t(confirmErrKey) : null;

    setEmailError(emailMsg);
    setPasswordError(passMsg);
    setConfirmError(confirmMsg);
    if (
      focusFirstError([
        [emailMsg, emailRef],
        [passMsg, passwordRef],
        [confirmMsg, confirmRef],
      ])
    ) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const result = await signUp(email, password);
    submittingRef.current = false;
    if (!mounted.current) return;
    setSubmitting(false);

    if (!result.ok) {
      if (result.errorKey === 'auth.errors.weakPassword') {
        const message = t(result.errorKey);
        setPasswordError(message);
        focusFirstError([[message, passwordRef]]);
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

    handleDone();
  }, [email, password, confirmPassword, signUp, t, handleDone, mounted, focusFirstError]);

  const locked = submitting || Boolean(confirmationEmail);

  return (
    <AuthFormLayout
      title={t('auth.signUp.title')}
      headerMode="back"
      onDismiss={handleGoToSignIn}
      scrollToTopTick={statusTick}
      footer={
        confirmationEmail ? (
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
        )
      }
    >
      <StatusBanner
        variant={confirmationEmail ? 'success' : 'error'}
        message={
          confirmationEmail
            ? t('auth.signUp.confirmationSent', { email: confirmationEmail })
            : bannerError
        }
        announceTick={statusTick}
        testID={confirmationEmail ? 'sign-up-confirmation-banner' : 'sign-up-error-banner'}
      />
      {confirmationEmail || bannerError ? null : (
        <Text maxFontSizeMultiplier={2} style={styles.intro}>
          {t('auth.signUp.intro')}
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
        }}
        placeholder={t('auth.fields.emailPlaceholder')}
        errorText={emailError}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        editable={!locked}
        testID="sign-up-email"
        errorTestID="sign-up-email-error"
      />

      <AuthTextField
        ref={passwordRef}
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
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
        editable={!locked}
        testID="sign-up-password"
        errorTestID="sign-up-password-error"
      />

      <AuthTextField
        ref={confirmRef}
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
        editable={!locked}
        testID="sign-up-confirm-password"
        errorTestID="sign-up-confirm-password-error"
      />
    </AuthFormLayout>
  );
}

const styles = StyleSheet.create({
  // Figma D3: giriş açıklaması birincil metin renginde.
  intro: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.primary,
  },
});
