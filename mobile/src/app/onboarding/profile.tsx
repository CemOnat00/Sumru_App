import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, useWindowDimensions, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useFocusOnMount } from '@/a11y/focus';
import { FormButton } from '@/components/FormButton';
import { ProfileOptionList } from '@/components/profile/ProfileOptionList';
import { useProfile } from '@/profile/ProfileProvider';
import { colors, space, stroke, typography } from '@/theme/tokens';

const LARGE_FONT_SCALE = 1.5;

// İlk açılış profil sorusu (Figma F2). İki çıkışta da "soruldu" bilgisi saklanır.
export default function OnboardingProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { profile, setProfile, markProfileAsked } = useProfile();
  // Seçim "Devam"da kaydedilir; "Daha sonra" mevcut (varsayılan) profili değiştirmez.
  const { ready } = useProfile();
  const [draft, setDraft] = useState(profile);
  const touched = useRef(false);
  // Saklı değer okunduktan sonra, kullanıcı dokunmadıysa taslak ona eşitlenir.
  useEffect(() => {
    if (ready && !touched.current) setDraft(profile);
  }, [ready, profile]);
  // Büyük yazıda sabit alt alan ekranı yer: düğmeler içeriğin sonuna alınır.
  const largeText = useWindowDimensions().fontScale > LARGE_FONT_SCALE;
  const titleRef = useFocusOnMount();

  const finish = useCallback(() => {
    markProfileAsked();
    router.replace('/');
  }, [markProfileAsked, router]);

  const skip = finish;
  const proceed = () => {
    setProfile(draft);
    finish();
  };

  // Android geri tuşu "Daha sonra" gibi davranır.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      skip();
      return true;
    });
    return () => sub.remove();
  }, [skip]);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView testID="onboarding-scroll" contentContainerStyle={styles.content}>
        <Text
          ref={titleRef}
          accessibilityRole="header"
          maxFontSizeMultiplier={2}
          style={styles.title}
          testID="onboarding-title"
        >
          {t('profile.onboarding.title')}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.intro}>
          {t('profile.onboarding.intro')}
        </Text>
        <ProfileOptionList
          value={draft}
          onChange={(code) => {
            touched.current = true;
            setDraft(code);
          }}
        />
        <Text maxFontSizeMultiplier={2} style={styles.note}>
          {t('profile.onboarding.later')}
        </Text>
        {largeText ? (
          <View style={styles.actions}>
            <FormButton
              variant="primary"
              label={t('profile.onboarding.continue')}
              hint={t('profile.onboarding.continueHint')}
              onPress={proceed}
              testID="onboarding-continue"
            />
            <FormButton
              variant="text"
              label={t('profile.onboarding.skip')}
              hint={t('profile.onboarding.skipHint')}
              onPress={skip}
              testID="onboarding-skip"
            />
          </View>
        ) : null}
      </ScrollView>
      {!largeText ? (
        <View style={styles.actions}>
          <FormButton
            variant="primary"
            label={t('profile.onboarding.continue')}
            hint={t('profile.onboarding.continueHint')}
            onPress={proceed}
            testID="onboarding-continue"
          />
          <FormButton
            variant="text"
            label={t('profile.onboarding.skip')}
            hint={t('profile.onboarding.skipHint')}
            onPress={skip}
            testID="onboarding-skip"
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  content: { paddingHorizontal: space[4], paddingTop: space[5], paddingBottom: space[4] },
  title: { ...typography.title, fontSize: 26, lineHeight: 32, color: colors.text.primary },
  intro: { ...typography.body, marginTop: space[2], color: colors.text.primary },
  note: { ...typography.note, marginTop: space[3], color: colors.text.secondary },
  actions: {
    gap: space[1],
    padding: space[4],
    borderTopWidth: stroke.default,
    borderTopColor: colors.border.subtle,
  },
});
