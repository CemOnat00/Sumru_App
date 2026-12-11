import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { colors, minTarget, space } from '@/theme/tokens';

interface ScreenHeaderProps {
  title: string;
}

// Geri düğmesi + erişilebilir başlık. Derin bağlantıyla açılıp geri gidecek ekran yoksa ana ekrana döner.
export function ScreenHeader({ title }: ScreenHeaderProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        accessibilityHint={t('common.backHint')}
        onPress={goBack}
        style={styles.back}
        testID="screen-back"
      >
        <MaterialIcon name="arrow_back" size={24} color={colors.icon.primary} />
      </Pressable>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={2}
        style={styles.title}
        testID="screen-title"
      >
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[2] },
  back: { width: minTarget, height: minTarget, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.text.primary },
});
