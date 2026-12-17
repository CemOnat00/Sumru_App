import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { FormButton } from '@/components/FormButton';
import { InfoStrip } from '@/components/InfoStrip';
import { SumruMap, type SumruMapHandle } from '@/components/map';
import { RouteProfileLine } from '@/components/route/RouteProfileLine';
import { StepRow } from '@/components/route/StepRow';
import { RouteFixtureBanner } from '@/components/route/RouteFixtureBanner';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { errorMessageKey } from '@/points/errors';
import { destinationParams, parseSelection } from '@/route/params';
import { summaryTexts } from '@/route/summary';
import { useRouteResult } from '@/route/useRouteResult';
import { colors, radius, space, stroke, typography } from '@/theme/tokens';

const SHEET_MAX_HEIGHT_RATIO = 0.5;
const NO_ROUTE_KEY = 'route.error.no_route';

// C4-C5-C7: rota hesaplanır (yükleniyor), özet + harita çizgisi ya da "rota bulunamadı".
export default function RouteResultScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const push = useGuardedPush();
  const { height } = useWindowDimensions();
  const { destination, hasSelection, start, locating, locateFailed, query, params } =
    useRouteResult();
  const mapRef = useRef<SumruMapHandle>(null);
  const [retried, setRetried] = useState(false);

  const route = query.data;
  const routeLine = useMemo(
    () =>
      route && start && destination
        ? {
            coordinates: route.polyline,
            startLabel: t('route.result.startMarker', { name: start.name }),
            endLabel: t('route.result.endMarker', { name: destination.name }),
          }
        : undefined,
    [route, start, destination, t],
  );

  // Parametreler bozuksa ya da eksikse hedef seçimine yönlendiren durum.
  const changeStart = () =>
    router.replace({
      pathname: '/route/start',
      params: destinationParams(parseSelection(params)),
    } as never);
  const changeDestination = () => router.replace('/route/destination' as never);
  const showSteps = () => push({ pathname: '/route/steps', params: stringParams(params) });

  const changeButtons = (
    <>
      <ActionButton
        label={t('route.result.changeStart')}
        hint={t('route.result.changeStartHint')}
        onPress={changeStart}
        testID="result-change-start"
      />
      <ActionButton
        label={t('route.result.changeDestination')}
        hint={t('route.result.changeDestinationHint')}
        onPress={changeDestination}
        testID="result-change-destination"
      />
    </>
  );

  let sheet;
  if (!hasSelection) {
    sheet = (
      <StateMessage text={t('route.result.missing')} testID="result-missing">
        <ActionButton
          label={t('route.result.changeDestination')}
          hint={t('route.result.changeDestinationHint')}
          onPress={changeDestination}
          testID="result-missing-action"
        />
      </StateMessage>
    );
  } else if (locating) {
    sheet = <StateMessage text={t('route.result.locating')} busy testID="result-locating" />;
  } else if (locateFailed) {
    sheet = (
      <StateMessage text={t('route.result.locateFailed')} testID="result-locate-failed">
        {changeButtons}
      </StateMessage>
    );
  } else if (query.isPending || !route) {
    sheet = query.isError ? null : (
      <StateMessage text={t('route.result.loading')} busy testID="result-loading" />
    );
  }
  if (!sheet && query.isError) {
    const key = errorMessageKey(query.error);
    if (key === NO_ROUTE_KEY) {
      // C7: kısa neden + çıkış yolları.
      sheet = (
        <View style={styles.card} testID="result-no-route">
          <Text accessibilityRole="header" maxFontSizeMultiplier={2} style={styles.title}>
            {t('route.result.noRouteTitle')}
          </Text>
          <RouteProfileLine />
          <StateMessage
            text={t(NO_ROUTE_KEY)}
            focusOnMount={retried}
            testID="result-no-route-reason"
          >
            {changeButtons}
          </StateMessage>
        </View>
      );
    } else {
      sheet = (
        <StateMessage text={t(key)} focusOnMount={retried} testID="result-error">
          <ActionButton
            label={t('common.retry')}
            hint={t('common.retryHint')}
            onPress={() => {
              setRetried(true);
              void query.refetch();
            }}
            testID="result-retry"
          />
          {changeButtons}
        </StateMessage>
      );
    }
  }
  if (!sheet && route && start && destination) {
    const { visible, spoken } = summaryTexts(route, t);
    const first = route.written_steps[0];
    sheet = (
      <View style={styles.card} testID="result-summary">
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={2}
          style={styles.title}
          testID="result-title"
        >
          {destination.name}
        </Text>
        <RouteProfileLine />
        {route.already_at_destination ? (
          <Text maxFontSizeMultiplier={2} style={styles.summary} testID="result-already">
            {t('route.result.alreadyThere')}
          </Text>
        ) : (
          <Text
            accessibilityLabel={spoken}
            maxFontSizeMultiplier={2}
            style={styles.summary}
            testID="result-summary-text"
          >
            {visible}
          </Text>
        )}
        <Text maxFontSizeMultiplier={2} style={styles.fromTo}>
          {t('route.result.fromTo', { from: start.name, to: destination.name })}
        </Text>
        {first ? (
          <View>
            <Text maxFontSizeMultiplier={2} style={styles.preview}>
              {t('route.result.firstStep')}
            </Text>
            <StepRow
              step={first}
              index={1}
              total={route.written_steps.length}
              testID="result-first-step"
            />
          </View>
        ) : null}
        {route.summary.steps_segments_count > 0 ? (
          <InfoStrip text={t('route.result.stairsNotice')} testID="result-stairs-notice" />
        ) : null}
        <FormButton
          variant="primary"
          label={t('route.result.showSteps')}
          hint={t('route.result.showStepsHint')}
          onPress={showSteps}
          testID="result-show-steps"
        />
        {changeButtons}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('route.result.title')} />
      <View style={styles.banner}>
        <RouteFixtureBanner />
      </View>
      <View style={styles.map}>
        <SumruMap
          ref={mapRef}
          accessibilityLabel={t('route.result.mapLabel')}
          routeLine={routeLine}
        />
      </View>
      <ScrollView
        style={[styles.sheet, { maxHeight: height * SHEET_MAX_HEIGHT_RATIO }]}
        contentContainerStyle={styles.sheetContent}
      >
        {sheet}
      </ScrollView>
    </SafeAreaView>
  );
}

function stringParams(p: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(p)) {
    const s = Array.isArray(v) ? v[0] : v;
    if (typeof s === 'string') out[k] = s;
  }
  return out;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  banner: { paddingHorizontal: space[4], paddingBottom: space[2] },
  map: { flex: 1, minHeight: 160 },
  sheet: {
    flexGrow: 0,
    borderTopWidth: stroke.strong,
    borderTopColor: colors.border.strong,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    backgroundColor: colors.bg.surface,
  },
  sheetContent: { padding: space[3], gap: space[2] },
  card: { gap: space[3] },
  title: { ...typography.title, color: colors.text.primary },
  summary: { ...typography.label, fontSize: 17, color: colors.text.primary },
  fromTo: { ...typography.note, color: colors.text.secondary },
  preview: { ...typography.note, color: colors.text.secondary },
});
