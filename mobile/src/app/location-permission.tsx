import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDelayedAnnounce } from '@/a11y/announce';
import { useFocusOnMount } from '@/a11y/focus';
import { ActionButton } from '@/components/ActionButton';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { markLocationPromptSeen } from '@/location/prompt-storage';
import { requestForegroundLocationPermission } from '@/location/useForegroundLocationStatus';
import { colors, space, stroke, typography } from '@/theme/tokens';

// Konum izni ön ekranı (Figma F3). Sistem izin penceresinden önce açılır; neden istendiğini ve
// gizlilik bilgisini açıklar. Kullanıcı "Şimdi değil" dese de harita çalışmaya devam eder.
export default function LocationPermissionScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const titleRef = useFocusOnMount();
  const [requesting, setRequesting] = useState(false);
  // İzin penceresi hata ya da kapalı konum servisiyle sonuçlanırsa ekran kapanmaz, kısa açıklama gösterir.
  const [problem, setProblem] = useState<'error' | 'servicesDisabled' | null>(null);
  const problemText = problem ? t(`location.prePrompt.${problem}`) : null;
  useDelayedAnnounce(problemText);

  const leave = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const handleSkip = useCallback(async () => {
    if (requesting) return;
    await markLocationPromptSeen();
    leave();
  }, [leave, requesting]);

  const handleGrant = useCallback(async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      await markLocationPromptSeen();
      const result = await requestForegroundLocationPermission();
      if (result === 'error' || result === 'servicesDisabled') {
        setProblem(result);
        return;
      }
      leave();
    } finally {
      setRequesting(false);
    }
  }, [leave, requesting]);

  // Android geri tuşu "Şimdi değil" gibi davranır.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void handleSkip();
      return true;
    });
    return () => sub.remove();
  }, [handleSkip]);

  return (
    <SafeAreaView
      style={styles.container}
      edges={['top', 'bottom']}
      testID="location-preprompt-root"
      // iOS iki parmakla "Z" hareketi: "Şimdi değil" ile aynı.
      onAccessibilityEscape={() => void handleSkip()}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.iconWrap} accessible={false}>
          <MaterialIcon name="my_location" size={56} color={colors.icon.primary} />
        </View>
        <Text
          ref={titleRef}
          accessibilityRole="header"
          maxFontSizeMultiplier={2}
          style={styles.title}
          testID="location-preprompt-title"
        >
          {t('location.prePrompt.title')}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.body}>
          {t('location.prePrompt.purpose')}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.body}>
          {t('location.prePrompt.privacy')}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.body}>
          {t('location.prePrompt.fallback')}
        </Text>
        {problemText ? (
          <Text
            accessibilityLiveRegion={Platform.OS === 'android' ? 'assertive' : undefined}
            maxFontSizeMultiplier={2}
            style={styles.problem}
            testID="location-preprompt-problem"
          >
            {`${t(problem === 'error' ? 'common.status.error' : 'common.status.warning')} ${problemText}`}
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.actions}>
        <ActionButton
          variant="primary"
          fullWidth
          icon="my_location"
          label={t('location.prePrompt.grant')}
          hint={t('location.prePrompt.grantHint')}
          busy={requesting}
          onPress={() => void handleGrant()}
          testID="location-preprompt-grant"
        />
        <ActionButton
          variant="secondary"
          fullWidth
          label={t('location.prePrompt.notNow')}
          hint={t('location.prePrompt.notNowHint')}
          disabled={requesting}
          onPress={() => void handleSkip()}
          testID="location-preprompt-skip"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.surface,
  },
  content: {
    paddingHorizontal: space[4],
    paddingTop: space[6],
    paddingBottom: space[4],
    gap: space[3],
  },
  iconWrap: {
    alignItems: 'flex-start',
  },
  title: {
    ...typography.headingXl,
    color: colors.text.primary,
  },
  body: {
    ...typography.bodyL,
    color: colors.text.primary,
  },
  problem: {
    ...typography.bodyLStrong,
    color: colors.status.errorText,
    padding: space[3],
    borderWidth: stroke.strong,
    borderColor: colors.status.errorBorder,
    backgroundColor: colors.status.errorBg,
  },
  actions: {
    gap: space[3],
    paddingHorizontal: space[4],
    paddingTop: space[3],
    paddingBottom: space[4],
    borderTopWidth: stroke.default,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
});
