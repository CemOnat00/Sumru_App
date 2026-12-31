import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { colors, space, typography } from '@/theme/tokens';

// Tanımsız adres (bozuk derin bağlantı). "/" ana ekranı ilk açılış profil sorusunu kendisi yönetir.
export default function NotFoundScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('notFound.title')} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text maxFontSizeMultiplier={2} style={styles.body}>
          {t('notFound.body')}
        </Text>
        <ActionButton
          variant="primary"
          fullWidth
          icon="map"
          label={t('notFound.backToMap')}
          hint={t('notFound.backToMapHint')}
          onPress={() => router.dismissTo('/')}
          testID="not-found-back"
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  content: { padding: space[4], gap: space[4] },
  body: { ...typography.bodyL, color: colors.text.primary },
});
