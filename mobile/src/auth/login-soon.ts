import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';

// Giriş ekranı (T-54, Ali) gelene kadar "Giriş yap" eylemleri bu bildirimi gösterir.
export function useLoginSoon(): () => void {
  const { t } = useTranslation();
  return useCallback(() => {
    Alert.alert(t('auth.loginSoon.title'), t('auth.loginSoon.message'), [
      { text: t('auth.loginSoon.ok') },
    ]);
  }, [t]);
}
