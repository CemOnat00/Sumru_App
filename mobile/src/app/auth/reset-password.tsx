import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, type TextInputInstance } from 'react-native';

import { useDelayedAnnounce } from '@/a11y/announce';
import { useAuth } from '@/auth/AuthContext';
import {
  MIN_PASSWORD_LENGTH,
  validateConfirmPassword,
  validateNewPassword,
} from '@/auth/validation';
import { ActionButton } from '@/components/ActionButton';
import { AuthFormLayout } from '@/components/auth/AuthFormLayout';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { PrimaryButton } from '@/components/auth/PrimaryButton';
import { StateMessage } from '@/components/StateMessage';
import { StatusBanner } from '@/components/StatusBanner';
import { useMountedRef } from '@/lib/use-mounted-ref';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { colors } from '@/theme/tokens';

// Şifre sıfırlama e-postasındaki bağlantı (sumru://auth/reset-password?code=...) bu ekranı açar.
// AuthProvider bağlantıdaki PKCE koduyla kurtarma oturumunu kurar; burada yeni şifre belirlenir.
export default function ResetPasswordScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const push = useGuardedPush();
  const { passwordRecovery, updatePassword } = useAuth();
  const mounted = useMountedRef();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [statusTick, setStatusTick] = useState(0);
  const [fieldErrorAnnouncement, setFieldErrorAnnouncement] = useState<string | null>(null);
  const [fieldErrorTick, setFieldErrorTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  useDelayedAnnounce(fieldErrorAnnouncement, fieldErrorTick);

  const handleClose = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const handleRequestNewLink = useCallback(() => {
    push('/auth/forgot-password');
  }, [push]);

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current) return;
    setBannerError(null);

    const passErrKey = validateNewPassword(password);
    const confirmErrKey = validateConfirmPassword(password, confirmPassword);
    const passMsg = passErrKey ? t(passErrKey, { min: MIN_PASSWORD_LENGTH }) : null;
    const confirmMsg = confirmErrKey ? t(confirmErrKey) : null;
    setPasswordError(passMsg);
    setConfirmError(confirmMsg);
    if (passMsg || confirmMsg) {
      (passMsg ? passwordRef : confirmRef).current?.focus();
      setFieldErrorAnnouncement(passMsg ?? confirmMsg);
      setFieldErrorTick((n) => n + 1);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const result = await updatePassword(password);
    submittingRef.current = false;
    if (!mounted.current) return;
    setSubmitting(false);

    if (!result.ok) {
      const message = t(result.errorKey ?? 'auth.errors.unknown');
      if (
        result.errorKey === 'auth.errors.weakPassword' ||
        result.errorKey === 'auth.errors.samePassword'
      ) {
        setPasswordError(message);
        passwordRef.current?.focus();
        setFieldErrorAnnouncement(message);
        setFieldErrorTick((n) => n + 1);
      } else {
        setBannerError(message);
        setStatusTick((n) => n + 1);
      }
      return;
    }
    // Başarı görünümüne AuthProvider'daki 'completed' durumu geçirir (ayrı yerel durum yok).
    setStatusTick((n) => n + 1);
  }, [password, confirmPassword, updatePassword, t, mounted]);

  if (passwordRecovery === 'completed') {
    return (
      <AuthFormLayout
        title={t('auth.reset.title')}
        headerMode="close"
        onDismiss={handleClose}
        scrollToTopTick={statusTick}
        footer={
          <PrimaryButton
            label={t('auth.reset.backToMap')}
            onPress={handleClose}
            testID="reset-back-to-map"
          />
        }
      >
        <StatusBanner
          variant="success"
          message={t('auth.reset.success')}
          announceTick={statusTick}
          testID="reset-success-banner"
        />
      </AuthFormLayout>
    );
  }

  if (passwordRecovery === 'checking' || passwordRecovery === 'verifying') {
    return (
      <AuthFormLayout
        title={t('auth.reset.title')}
        headerMode="close"
        onDismiss={handleClose}
        footer={null}
      >
        <StateMessage text={t('auth.reset.verifying')} busy testID="reset-verifying" />
      </AuthFormLayout>
    );
  }

  if (passwordRecovery === 'signedIn') {
    return (
      <AuthFormLayout
        title={t('auth.reset.title')}
        headerMode="close"
        onDismiss={handleClose}
        footer={
          <PrimaryButton
            label={t('auth.reset.backToMap')}
            onPress={handleClose}
            testID="reset-back-to-map"
          />
        }
      >
        <StatusBanner
          variant="warning"
          message={t('auth.reset.signedIn')}
          announceTick={0}
          testID="reset-signed-in-banner"
        />
      </AuthFormLayout>
    );
  }

  if (passwordRecovery !== 'ready') {
    return (
      <AuthFormLayout
        title={t('auth.reset.title')}
        headerMode="close"
        onDismiss={handleClose}
        footer={
          <ActionButton
            label={t('auth.reset.requestNewLink')}
            hint={t('auth.reset.requestNewLinkHint')}
            onPress={handleRequestNewLink}
            testID="reset-request-new-link"
          />
        }
      >
        <StatusBanner
          variant="error"
          message={t('auth.reset.invalidLink')}
          announceTick={0}
          testID="reset-invalid-banner"
        />
      </AuthFormLayout>
    );
  }

  return (
    <AuthFormLayout
      title={t('auth.reset.title')}
      headerMode="close"
      onDismiss={handleClose}
      scrollToTopTick={statusTick}
      footer={
        <PrimaryButton
          label={submitting ? t('auth.reset.submitting') : t('auth.reset.submit')}
          onPress={() => void handleSubmit()}
          busy={submitting}
          testID="reset-submit"
        />
      }
    >
      <StatusBanner
        variant="error"
        message={bannerError}
        announceTick={statusTick}
        testID="reset-error-banner"
      />
      {bannerError ? null : (
        <Text maxFontSizeMultiplier={2} style={styles.intro}>
          {t('auth.reset.intro')}
        </Text>
      )}

      <AuthTextField
        ref={passwordRef}
        label={t('auth.reset.newPasswordLabel')}
        icon="lock"
        value={password}
        onChangeText={(next) => {
          setPassword(next);
          if (passwordError) setPasswordError(null);
        }}
        placeholder={t('auth.reset.newPasswordPlaceholder')}
        errorText={passwordError}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="password-new"
        textContentType="newPassword"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
        editable={!submitting}
        testID="reset-password"
        errorTestID="reset-password-error"
      />

      <AuthTextField
        ref={confirmRef}
        label={t('auth.reset.confirmNewPasswordLabel')}
        icon="lock"
        value={confirmPassword}
        onChangeText={(next) => {
          setConfirmPassword(next);
          if (confirmError) setConfirmError(null);
        }}
        placeholder={t('auth.reset.confirmNewPasswordPlaceholder')}
        errorText={confirmError}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="password-new"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={() => void handleSubmit()}
        editable={!submitting}
        testID="reset-confirm-password"
        errorTestID="reset-confirm-password-error"
      />
    </AuthFormLayout>
  );
}

const styles = StyleSheet.create({
  intro: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.primary,
  },
});
