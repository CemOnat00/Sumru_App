import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useLoginSoon } from '@/auth/login-soon';
import { ActionButton } from '@/components/ActionButton';
import { colors, space } from '@/theme/tokens';

// "Fotoğraf veya bilgi eklemek için giriş yapın" + ikincil "Giriş yap". Giriş henüz yok:
// düğme ortak "Giriş yakında" uyarısını açar (useLoginSoon).
export function LoginPrompt() {
  const { t } = useTranslation();
  const loginSoon = useLoginSoon();
  return (
    <View style={styles.box} testID="login-prompt">
      <Text maxFontSizeMultiplier={2} style={styles.text}>
        {t('points.detail.loginPrompt')}
      </Text>
      <ActionButton
        label={t('points.detail.login')}
        hint={t('points.detail.loginHint')}
        onPress={loginSoon}
        testID="login-button"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space[2] },
  text: { fontSize: 15, lineHeight: 20, color: colors.text.secondary },
});
