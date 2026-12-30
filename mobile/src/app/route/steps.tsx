import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { LiveStatus } from '@/components/route/LiveStatus';
import { RouteFixtureBanner } from '@/components/route/RouteFixtureBanner';
import { RouteProfileLine } from '@/components/route/RouteProfileLine';
import { StepRow } from '@/components/route/StepRow';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { StatusBanner } from '@/components/StatusBanner';
import { errorMessageKey } from '@/points/errors';
import { isPermanentRouteError } from '@/route/errors';
import { useLacksAccessibleEntrance } from '@/route/hooks';
import { useRouteExits } from '@/route/navigation';
import { summaryTexts } from '@/route/summary';
import { useRouteResult } from '@/route/useRouteResult';
import { colors, space, typography } from '@/theme/tokens';

// C6: yazılı adımlar. Harita adım listesinin yerine geçmez; tüm bilgi metinle de verilir.
// Rota, sonuç ekranının önbelleğinden gelir (aynı sorgu anahtarı); konum da sonuç ekranından paylaşılır.
export default function RouteStepsScreen() {
  const { t } = useTranslation();
  const { destination, hasSelection, locating, locateFailed, query, routeProfile, params } =
    useRouteResult();
  const lacksEntrance = useLacksAccessibleEntrance(destination, routeProfile);
  const { changeStart, changeDestination, showOnMap } = useRouteExits(params);
  const [retried, setRetried] = useState(false);
  const route = query.data;

  const exitButtons = (
    <>
      <ActionButton
        label={t('route.result.changeStart')}
        hint={t('route.result.changeStartHint')}
        onPress={changeStart}
        testID="steps-change-start"
      />
      <ActionButton
        label={t('route.result.changeDestination')}
        hint={t('route.result.changeDestinationHint')}
        onPress={changeDestination}
        testID="steps-change-destination"
      />
    </>
  );

  // Tek durum bölgesi: "yükleniyor" -> özet aynı Text'te değişir ve bitince duyurulur.
  let status = { text: '', label: undefined as string | undefined, busy: false };
  let problem = null;
  let list = null;
  if (!hasSelection) {
    problem = (
      <StateMessage text={t('route.result.missing')} flush testID="steps-missing">
        <ActionButton
          label={t(
            destination ? 'route.result.changeDestination' : 'route.result.chooseDestination',
          )}
          hint={t(
            destination
              ? 'route.result.changeDestinationHint'
              : 'route.result.chooseDestinationHint',
          )}
          onPress={changeDestination}
          testID="steps-missing-action"
        />
      </StateMessage>
    );
  } else if (locateFailed) {
    problem = (
      <StateMessage text={t('route.result.locateFailed')} flush testID="steps-locate-failed">
        {exitButtons}
      </StateMessage>
    );
  } else if (locating || query.isPending) {
    status = { text: t('route.result.loading'), label: undefined, busy: true };
  } else if (query.isError || !route) {
    const key = errorMessageKey(query.error);
    problem = (
      <StateMessage text={t(key)} focusOnMount={retried} flush testID="steps-error">
        {isPermanentRouteError(key) ? (
          exitButtons
        ) : (
          <ActionButton
            label={t('common.retry')}
            hint={t('common.retryHint')}
            onPress={() => {
              setRetried(true);
              void query.refetch();
            }}
            testID="steps-retry"
          />
        )}
      </StateMessage>
    );
  } else if (route.already_at_destination) {
    // Sonuç ekranı bu durumda "Adımları göster" sunmaz; doğrudan açılırsa aynı mesaj görünür.
    status = {
      text: t('route.result.alreadyThere'),
      label: t('route.result.alreadyThere'),
      busy: false,
    };
  } else {
    const { visible, spoken } = summaryTexts(route, t);
    const total = route.written_steps.length;
    status = { text: visible, label: spoken, busy: false };
    list = (
      <View accessibilityRole="list" testID="steps-list">
        <Text accessibilityRole="header" maxFontSizeMultiplier={2} style={styles.listTitle}>
          {t('route.steps.listLabel')}
        </Text>
        {route.written_steps.map((s, i) => (
          <StepRow key={s.step_no} step={s} index={i + 1} total={total} testID={`step-${i + 1}`} />
        ))}
      </View>
    );
  }

  const ready = hasSelection && !locating && !locateFailed && !query.isError && Boolean(route);
  const entranceWarning = ready && lacksEntrance ? t('route.noAccessibleEntrance') : null;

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
        {hasSelection && !locateFailed ? <RouteProfileLine /> : null}
        <LiveStatus
          text={status.text}
          label={status.label}
          announceAlso={
            entranceWarning ? `${t('common.status.warning')} ${entranceWarning}` : undefined
          }
          busy={status.busy}
          tick={query.dataUpdatedAt}
          testID={
            route?.already_at_destination
              ? 'steps-already'
              : route && !status.busy
                ? 'steps-summary'
                : 'steps-status'
          }
          style={styles.summary}
        />
        <StatusBanner variant="warning" message={entranceWarning} testID="steps-entrance-warning" />
        {problem}
        {list}
      </ScrollView>
      <View style={styles.footer}>
        <ActionButton
          label={t('route.steps.showOnMap')}
          hint={t('route.steps.showOnMapHint')}
          onPress={showOnMap}
          testID="steps-show-on-map"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  content: { padding: space[4], gap: space[3] },
  summary: { ...typography.label, fontSize: 17 },
  listTitle: { ...typography.title, color: colors.text.primary },
  footer: { padding: space[4], borderTopWidth: 1, borderTopColor: colors.border.subtle },
});
