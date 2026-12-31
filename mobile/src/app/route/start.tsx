import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { FormButton } from '@/components/FormButton';
import { RadioCard } from '@/components/route/RadioCard';
import { RouteProfileLine } from '@/components/route/RouteProfileLine';
import { RouteFixtureBanner } from '@/components/route/RouteFixtureBanner';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { StatusBanner } from '@/components/StatusBanner';
import {
  openAppSettings,
  useForegroundLocationStatus,
} from '@/location/useForegroundLocationStatus';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { useProfile } from '@/profile/ProfileProvider';
import { errorMessageKey } from '@/points/errors';
import { useStartPlaces } from '@/route/hooks';
import { groupStartPlaces } from '@/route/places';
import { clearHerePosition } from '@/route/here-position';
import { parseSelection, placeToParams, type RawParams, startToParams } from '@/route/params';
import type { Place } from '@/route/places';
import { colors, space, typography } from '@/theme/tokens';

type Choice = { type: 'here' } | { type: 'place'; id: string };

function placeDescription(place: Place, t: (k: string) => string): string {
  if (place.isGate) return t('route.kind.gate');
  if (place.kind === 'poi' && place.category) return t(`route.category.${place.category}`);
  if (place.kind === 'entrance') {
    return place.isAccessible ? t('route.kind.entranceAccessible') : t('route.kind.entrance');
  }
  return t(`route.kind.${place.kind}`);
}

// C2/C3: "Bulunduğum yer" ya da bir başlangıç yeri; tek seçimli kartlar. Konum izni yoksa liste
// açık gelir, "Bulunduğum yer" devre dışıdır ve nedeni yazılıdır.
export default function RouteStartScreen() {
  const { t } = useTranslation();
  const push = useGuardedPush();
  const { routeProfile } = useProfile();
  const params = useLocalSearchParams() as RawParams;
  const { destination } = parseSelection(params);
  const status = useForegroundLocationStatus();
  const places = useStartPlaces(routeProfile);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [retried, setRetried] = useState(false);

  const hereUsable = status === 'granted';
  const hereReason =
    status === 'denied'
      ? t('route.start.hereDeniedReason')
      : status === 'servicesDisabled'
        ? t('route.start.hereServicesReason')
        : status === 'undetermined'
          ? t('route.start.hereUndeterminedReason')
          : status === 'error'
            ? t('route.start.hereErrorReason')
            : status === 'pending'
              ? t('route.start.herePendingReason')
              : null;

  const bannerMessage =
    status === 'denied'
      ? t('route.start.bannerDenied')
      : status === 'undetermined'
        ? t('route.start.bannerUndetermined')
        : status === 'servicesDisabled'
          ? t('route.start.bannerServicesDisabled')
          : null;

  // Hedefin kendisi başlangıç listesinde görünmez (aynı konuma rota anlamsız).
  const list = useMemo(
    () =>
      (places.data ?? []).filter(
        (p) => !destination || !(p.lat === destination.lat && p.lng === destination.lng),
      ),
    [places.data, destination],
  );
  const groups = useMemo(() => groupStartPlaces(list), [list]);
  const selectedPlace = choice?.type === 'place' ? list.find((p) => p.id === choice.id) : undefined;
  const canSubmit =
    Boolean(destination) && (choice?.type === 'here' ? hereUsable : Boolean(selectedPlace));

  const renderCard = (p: Place) => {
    const desc = placeDescription(p, t);
    return (
      <RadioCard
        key={p.id}
        name={p.name}
        description={desc}
        checked={choice?.type === 'place' && choice.id === p.id}
        accessibilityLabel={`${p.name}, ${desc}`}
        onPress={() => setChoice({ type: 'place', id: p.id })}
        testID={`start-option-${p.id}`}
      />
    );
  };
  // Başlık radiogroup dışında; her grup yalnızca seçeneklerini sarar (seçim yine tek).
  const renderGroup = (titleKey: string, items: Place[]) => (
    <View key={titleKey}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={2} style={styles.section}>
        {t(titleKey)}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={t(titleKey)}>
        {items.map(renderCard)}
      </View>
    </View>
  );

  const submit = () => {
    if (!destination || !canSubmit) return;
    const start =
      choice?.type === 'here'
        ? ({ type: 'here' } as const)
        : selectedPlace
          ? ({ type: 'place', place: selectedPlace } as const)
          : null;
    if (!start) return;
    // Yeni rota denemesi: "Bulunduğum yer" konumu sonuç ekranında yeniden okunur.
    clearHerePosition();
    push({
      pathname: '/route/result',
      params: { ...placeToParams(destination, 'd'), ...startToParams(start) },
    });
  };

  if (!destination) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <ScreenHeader title={t('route.start.title')} />
        <StateMessage text={t('route.result.missing')} testID="start-missing">
          <ActionButton
            label={t('route.result.chooseDestination')}
            hint={t('route.result.chooseDestinationHint')}
            onPress={() => push('/route/destination')}
            testID="start-missing-action"
          />
        </StateMessage>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('route.start.title')} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text maxFontSizeMultiplier={2} style={styles.destination} testID="start-destination">
          {t('route.start.destinationLine', { name: destination.name })}
        </Text>
        <RouteProfileLine />
        <RouteFixtureBanner />
        {bannerMessage ? (
          <StatusBanner
            variant="warning"
            message={bannerMessage}
            actionLabel={
              status === 'undetermined'
                ? t('map.location.grantPermission')
                : t('map.location.openSettings')
            }
            actionHint={
              status === 'undetermined'
                ? t('map.location.grantPermissionHint')
                : t('map.location.openSettingsHint')
            }
            onAction={
              status === 'undetermined'
                ? () => push('/location-permission')
                : () => void openAppSettings()
            }
            actionTestID={
              status === 'undetermined' ? 'start-grant-permission' : 'start-open-settings'
            }
            announceTick={0}
            testID="start-location-banner"
          />
        ) : null}
        <Text accessibilityRole="header" maxFontSizeMultiplier={2} style={styles.section}>
          {t('route.start.radioGroup')}
        </Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t('route.start.radioGroup')}
          testID="start-radiogroup"
        >
          <RadioCard
            name={t('route.start.here')}
            description={hereUsable ? t('route.start.hereDescription') : (hereReason ?? '')}
            checked={choice?.type === 'here'}
            disabled={!hereUsable}
            // Devre dışı olduğu accessibilityState ile söylenir; etikette yalnızca neden yazılır.
            accessibilityLabel={
              hereUsable
                ? `${t('route.start.here')}, ${t('route.start.hereDescription')}`
                : `${t('route.start.here')}, ${hereReason ?? ''}`
            }
            onPress={() => hereUsable && setChoice({ type: 'here' })}
            testID="start-option-here"
          />
          {places.isSuccess ? groups.places.map(renderCard) : null}
        </View>
        {places.isSuccess && groups.gates.length > 0
          ? renderGroup('route.start.sectionGates', groups.gates)
          : null}
        {places.isSuccess && groups.transit.length > 0
          ? renderGroup('route.start.sectionTransit', groups.transit)
          : null}
        {places.isSuccess && groups.parking.length > 0
          ? renderGroup('route.start.sectionParking', groups.parking)
          : null}
        {places.isPending ? (
          <StateMessage text={t('route.start.loading')} busy flush testID="start-loading" />
        ) : places.isError ? (
          <StateMessage
            text={t(errorMessageKey(places.error))}
            focusOnMount={retried}
            flush
            testID="start-error"
          >
            <ActionButton
              label={t('common.retry')}
              hint={t('common.retryHint')}
              onPress={() => {
                setRetried(true);
                void places.refetch();
              }}
              testID="start-retry"
            />
          </StateMessage>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        {!canSubmit ? (
          <Text maxFontSizeMultiplier={2} style={styles.needs} testID="start-needs-selection">
            {t('route.start.submitNeedsSelection')}
          </Text>
        ) : null}
        <FormButton
          variant="primary"
          label={t('route.start.submit')}
          hint={t('route.start.submitHint')}
          disabled={!canSubmit}
          onPress={submit}
          testID="start-submit"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  content: { padding: space[4], gap: space[2] },
  destination: { ...typography.title, color: colors.text.primary },
  section: { ...typography.title, marginTop: space[4], color: colors.text.primary },
  footer: {
    padding: space[4],
    gap: space[2],
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
  },
  needs: { ...typography.note, color: colors.text.secondary },
});
