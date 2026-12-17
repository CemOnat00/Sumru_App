import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { useOpenSignIn } from '@/auth/useOpenSignIn';
import { ActionButton } from '@/components/ActionButton';
import { colors, space } from '@/theme/tokens';

// "Fotoğraf veya bilgi eklemek için giriş yapın" + ikincil "Giriş yap". Düğme gerçek giriş
// ekranını açar (useOpenSignIn). Giriş yapılmışsa ve oturum yüklenirken gösterilmez.
export function LoginPrompt() {
  const { t } = useTranslation();
  const openSignIn = useOpenSignIn();
  const { session, isLoading } = useAuth();
  if (session || isLoading) return null;
  return (
    <View style={styles.box} testID="login-prompt">
      <Text maxFontSizeMultiplier={2} style={styles.text}>
        {t('points.detail.loginPrompt')}
      </Text>
      <ActionButton
        label={t('points.detail.login')}
        hint={t('points.detail.loginHint')}
        onPress={openSignIn}
        testID="login-button"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space[2] },
  text: { fontSize: 15, lineHeight: 20, color: colors.text.secondary },
});
