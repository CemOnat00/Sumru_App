import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, type TextInputInstance, View } from 'react-native';

import { useDelayedAnnounce } from '@/a11y/announce';
import { useAuth } from '@/auth/AuthContext';
import { setHandoffEmail } from '@/auth/email-handoff';
import { normalizeEmail, validateEmail, validateSignInPassword } from '@/auth/validation';
import { ActionButton } from '@/components/ActionButton';
import { AuthFormLayout } from '@/components/auth/AuthFormLayout';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { PrimaryButton, TextLinkButton } from '@/components/auth/PrimaryButton';
import { StateMessage } from '@/components/StateMessage';
import { StatusBanner } from '@/components/StatusBanner';
import { useMountedRef } from '@/lib/use-mounted-ref';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { colors, radius, space, stroke, typography } from '@/theme/tokens';

// Figma D1 (Hesap · giriş) ve D2 (Hesap · giriş hatası); oturum açıksa Hesabım / Çıkış yap görünümü.
export default function SignInScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const push = useGuardedPush();
  const { user, isLoading, signIn, signOut } = useAuth();
  const mounted = useMountedRef();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [errorTick, setErrorTick] = useState(0);
  const [fieldErrorAnnouncement, setFieldErrorAnnouncement] = useState<string | null>(null);
  const [fieldErrorTick, setFieldErrorTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  // Çift basma / klavye "bitti" ile aynı anda gönderimi engeller (state güncellemesi gecikmeli).
  const submittingRef = useRef(false);

  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  // iOS: ilk alan hatası duyurulur (Android'de alanın canlı bölgesi okur).
  useDelayedAnnounce(fieldErrorAnnouncement, fieldErrorTick);

  const handleClose = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const showBannerError = useCallback((message: string) => {
    setBannerError(message);
    setErrorTick((n) => n + 1);
  }, []);

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current) return;
    setBannerError(null);

    const emailErrKey = validateEmail(email);
    const passErrKey = validateSignInPassword(password);
    const emailMsg = emailErrKey ? t(emailErrKey) : null;
    const passMsg = passErrKey ? t(passErrKey) : null;
    setEmailError(emailMsg);
    setPasswordError(passMsg);
    if (emailMsg || passMsg) {
      // Odak ilk hatalı alana gider; hata etiketin sonunda okunur.
      (emailMsg ? emailRef : passwordRef).current?.focus();
      setFieldErrorAnnouncement(emailMsg ?? passMsg);
      setFieldErrorTick((n) => n + 1);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const result = await signIn(email, password);
    submittingRef.current = false;
    // İstek sürerken ekran kapandıysa durum güncellenmez ve yeniden yönlendirme yapılmaz.
    if (!mounted.current) return;
    setSubmitting(false);

    if (!result.ok) {
      // D2: e-posta ve şifre değerleri korunur, üstte yüksek kontrastlı hata şeridi gösterilir.
      showBannerError(t(result.errorKey ?? 'auth.errors.unknown'));
      return;
    }
    handleClose();
  }, [email, password, signIn, t, handleClose, mounted, showBannerError]);

  const handleSignOut = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setBannerError(null);
    const result = await signOut();
    submittingRef.current = false;
    if (!mounted.current) return;
    setSubmitting(false);
    if (!result.ok) showBannerError(t(result.errorKey ?? 'auth.errors.unknown'));
  }, [signOut, t, mounted, showBannerError]);

  const handleForgotPassword = useCallback(() => {
    // E-posta rota URL'sine konmaz (bkz. email-handoff.ts); bellekten bir kez aktarılır.
    setHandoffEmail(normalizeEmail(email));
    push('/auth/forgot-password');
  }, [email, push]);

  const handleOpenSignUp = useCallback(() => {
    push('/auth/sign-up?from=sign-in');
  }, [push]);

  // Oturum durumu okunurken form ya da "Hesabım" yanlışlıkla bir an görünmesin.
  if (isLoading) {
    return (
      <AuthFormLayout
        title={t('auth.signIn.title')}
        headerMode="close"
        onDismiss={handleClose}
        footer={null}
      >
        <StateMessage text={t('auth.account.loading')} busy testID="auth-loading" />
      </AuthFormLayout>
    );
  }

  if (user) {
    return (
      <AuthFormLayout
        title={t('auth.account.title')}
        headerMode="close"
        onDismiss={handleClose}
        scrollToTopTick={errorTick}
        footer={
          <>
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
          </>
        }
      >
        <StatusBanner
          variant="error"
          message={bannerError}
          announceTick={errorTick}
          testID="auth-error-banner"
        />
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
      </AuthFormLayout>
    );
  }

  return (
    <AuthFormLayout
      title={t('auth.signIn.title')}
      headerMode="close"
      onDismiss={handleClose}
      scrollToTopTick={errorTick}
      footer={
        <>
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
        </>
      }
    >
      <StatusBanner
        variant="error"
        message={bannerError}
        announceTick={errorTick}
        testID="auth-error-banner"
      />
      {bannerError ? null : (
        <Text maxFontSizeMultiplier={2} style={styles.intro}>
          {t('auth.signIn.intro')}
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
        // Figma D2: üst hata şeridi varken e-posta yardım satırı gizlenir.
        helperText={bannerError ? undefined : t('auth.fields.emailHelper')}
        errorText={emailError}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        editable={!submitting}
        testID="sign-in-email"
        errorTestID="sign-in-email-error"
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
    </AuthFormLayout>
  );
}

const styles = StyleSheet.create({
  // Figma D1: giriş açıklaması birincil metin renginde.
  intro: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.primary,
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
});
