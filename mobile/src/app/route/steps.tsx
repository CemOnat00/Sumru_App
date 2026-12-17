import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { RouteProfileLine } from '@/components/route/RouteProfileLine';
import { StepRow } from '@/components/route/StepRow';
import { RouteFixtureBanner } from '@/components/route/RouteFixtureBanner';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { errorMessageKey } from '@/points/errors';
import { summaryTexts } from '@/route/summary';
import { useRouteResult } from '@/route/useRouteResult';
import { colors, space, typography } from '@/theme/tokens';

// C6: yazılı adımlar. Harita adım listesinin yerine geçmez; tüm bilgi metinle de verilir.
export default function RouteStepsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { destination, hasSelection, locating, locateFailed, query } = useRouteResult();
  const [retried, setRetried] = useState(false);
  const route = query.data;
  const backToMap = () =>
    router.canGoBack() ? router.back() : router.replace('/route/destination' as never);

  let body;
  if (!hasSelection || locateFailed) {
    body = <StateMessage text={t('route.result.missing')} testID="steps-missing" />;
  } else if (locating || query.isPending) {
    body = <StateMessage text={t('route.result.loading')} busy testID="steps-loading" />;
  } else if (query.isError || !route) {
    body = (
      <StateMessage
        text={t(errorMessageKey(query.error))}
        focusOnMount={retried}
        testID="steps-error"
      >
        <ActionButton
          label={t('common.retry')}
          hint={t('common.retryHint')}
          onPress={() => {
            setRetried(true);
            void query.refetch();
          }}
          testID="steps-retry"
        />
      </StateMessage>
    );
  } else {
    const { visible, spoken } = summaryTexts(route, t);
    const total = route.written_steps.length;
    body = (
      <>
        <RouteProfileLine />
        <Text
          accessibilityLabel={spoken}
          maxFontSizeMultiplier={2}
          style={styles.summary}
          testID="steps-summary"
        >
          {visible}
        </Text>
        <View accessibilityLabel={t('route.steps.listLabel')} testID="steps-list">
          {route.written_steps.map((s, i) => (
            <StepRow
              key={s.step_no}
              step={s}
              index={i + 1}
              total={total}
              testID={`step-${i + 1}`}
            />
          ))}
        </View>
      </>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader
        title={
          destination
            ? t('route.steps.titleFor', { name: destination.name })
            : t('route.steps.title')
        }
      />
      <ScrollView contentContainerStyle={styles.content}>
        <RouteFixtureBanner />
        {body}
      </ScrollView>
      <View style={styles.footer}>
        <ActionButton
          label={t('route.steps.showOnMap')}
          hint={t('route.steps.showOnMapHint')}
          onPress={backToMap}
          testID="steps-show-on-map"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  content: { padding: space[4], gap: space[3] },
  summary: { ...typography.label, fontSize: 17, color: colors.text.primary },
  footer: { padding: space[4], borderTopWidth: 1, borderTopColor: colors.border.subtle },
});
