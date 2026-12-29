import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type HostInstance, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FOCUS_DELAY_MS, focusNode, useFocusOnMount } from '@/a11y/focus';
import { matchPointsToEntrances } from '@/building/match-points';
import { ActionButton } from '@/components/ActionButton';
import { DescriptionCard } from '@/components/building/DescriptionCard';
import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { LiveStatus } from '@/components/route/LiveStatus';
import { SampleDataNotice } from '@/components/SampleDataNotice';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { StatusBanner } from '@/components/StatusBanner';
import { BUILDING_INFO_CODES, ENTRANCE_MATCH_M } from '@/config/building-info';
import { CAMPUS_BBOX } from '@/config/campus';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { usePointsInFixedBbox } from '@/points/hooks';
import type { AccessibilityPointType } from '@/points/types';
import { useProfile } from '@/profile/ProfileProvider';
import { useBuildingInfo } from '@/route/hooks';
import { placeToParams } from '@/route/params';
import type { BuildingRow, EntranceRow, Place } from '@/route/places';
import { colors, radius, space, stroke, typography } from '@/theme/tokens';

const VISIBLE_ENTRANCES = 3;

type PointsQuery = ReturnType<typeof usePointsInFixedBbox>;

function SectionTitle({ text, ref }: { text: string; ref?: React.Ref<HostInstance> }) {
  return (
    <Text ref={ref} accessibilityRole="header" maxFontSizeMultiplier={2} style={styles.section}>
      {text}
    </Text>
  );
}

// Renge ek olarak ikon ve "Uyarı:" etiketi.
function NoStepFreeWarning() {
  const { t } = useTranslation();
  const text = t('route.noAccessibleEntranceInfo');
  return (
    <View
      accessible
      accessibilityLabel={`${t('common.status.warning')} ${text}`}
      style={styles.warning}
      testID="building-warning"
    >
      <MaterialIcon name="warning" size={24} color={colors.status.warningBorder} />
      <Text maxFontSizeMultiplier={2} style={styles.warningText}>
        {text}
      </Text>
    </View>
  );
}

function Entrances({
  entrances,
  elevatorEntranceIds,
}: {
  entrances: EntranceRow[];
  elevatorEntranceIds: Set<string>;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const rank = (e: EntranceRow) =>
    e.is_accessible ? 0 : elevatorEntranceIds.has(e.id) ? 1 : e.is_main ? 2 : 3;
  const sorted = [...entrances].sort(
    (a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, 'tr'),
  );
  const visible = expanded ? sorted : sorted.slice(0, VISIBLE_ENTRANCES);

  return (
    <>
      <SectionTitle text={t('buildingInfo.entrances')} />
      {sorted.length === 0 ? (
        <StateMessage text={t('buildingInfo.noEntrances')} testID="building-no-entrances" />
      ) : null}
      {visible.map((e, i) => (
        <DescriptionCard
          key={e.id}
          title={e.label}
          description={e.description}
          nearElevator={elevatorEntranceIds.has(e.id)}
          accessibleEntrance={e.is_accessible}
          focusTitle={expanded && i === VISIBLE_ENTRANCES}
          testID={`entrance-card-${e.id}`}
        />
      ))}
      {sorted.length > VISIBLE_ENTRANCES ? (
        <ExpandButton
          count={sorted.length}
          expanded={expanded}
          onPress={() => setExpanded(!expanded)}
        />
      ) : null}
    </>
  );
}

function ExpandButton({
  count,
  expanded,
  onPress,
}: {
  count: number;
  expanded: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const label = expanded
    ? t('buildingInfo.fewerEntrances')
    : t('buildingInfo.allEntrances', { count });
  return (
    <FocusPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t(expanded ? 'buildingInfo.showLessHint' : 'buildingInfo.showAllHint')}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={styles.expand}
      testID="entrances-toggle"
    >
      <MaterialIcon
        name={expanded ? 'expand_less' : 'list'}
        size={24}
        color={colors.icon.primary}
      />
      <Text maxFontSizeMultiplier={2} style={styles.expandText}>
        {label}
      </Text>
    </FocusPressable>
  );
}

// Asansör / engelli WC bölümü.
function PointSection({
  kind,
  descriptions,
  titleRef,
}: {
  kind: 'elevator' | 'wc';
  descriptions: { id: string; description: string }[];
  titleRef?: React.Ref<HostInstance>;
}) {
  const { t } = useTranslation();
  return (
    <>
      <SectionTitle ref={titleRef} text={t(`buildingInfo.${kind}`)} />
      {descriptions.length ? (
        descriptions.map((p) => (
          <DescriptionCard key={p.id} description={p.description} testID={`${kind}-card`} />
        ))
      ) : (
        <Text maxFontSizeMultiplier={2} style={styles.empty}>
          {t(kind === 'elevator' ? 'buildingInfo.noElevator' : 'buildingInfo.noWc')}
        </Text>
      )}
    </>
  );
}

// Nokta sorgusu hatası: iki bölümün yerine tek uyarı ve tek düğme. "Kayıt yok" yazılmaz (yanlış
// bilgi olur). Yeniden denerken düğme yerinde kalır; mesaj değiştiği için yeni hata yine duyurulur.
function PointsProblem({ points, onRetry }: { points: PointsQuery; onRetry: () => void }) {
  const { t } = useTranslation();
  const busy = points.isFetching;
  return (
    <>
      <StatusBanner
        variant={busy ? 'info' : 'warning'}
        message={t(busy ? 'buildingInfo.pointsLoading' : 'buildingInfo.pointsError')}
        announceTick={points.errorUpdateCount}
        testID="points-problem"
      />
      <ActionButton
        label={t('common.retry')}
        hint={t('buildingInfo.pointsRetryHint')}
        busy={busy}
        onPress={onRetry}
        testID="points-retry"
      />
    </>
  );
}

function BuildingContent({
  building,
  place,
  entrances,
  points,
  focusOnMount,
}: {
  building: BuildingRow;
  place: Place;
  entrances: EntranceRow[];
  points: PointsQuery;
  focusOnMount: boolean;
}) {
  const { t } = useTranslation();
  const push = useGuardedPush();
  const navigation = useNavigation();
  // Altta rota yığını varsa ikinci bir yığın kurulmaz: ona dönülür.
  const routeHere = () => {
    const { routes, index } = navigation.getState() ?? { routes: [], index: 0 };
    push(
      { pathname: '/route/start', params: placeToParams(place, 'd') },
      { dismiss: routes.slice(0, index).some((r) => r.name === 'route') },
    );
  };
  const nameRef = useFocusOnMount(focusOnMount);
  const elevatorRef = useRef<HostInstance>(null);
  const [retried, setRetried] = useState(false);
  const retry = () => {
    setRetried(true);
    void points.refetch();
  };
  // "Tekrar dene" başarılı olunca düğme kaybolur; odak asansör başlığına gider.
  const recovered = retried && points.isSuccess;
  useEffect(() => {
    if (!recovered) return;
    const id = setTimeout(() => focusNode(elevatorRef.current), FOCUS_DELAY_MS);
    return () => clearTimeout(id);
  }, [recovered]);

  const own = entrances.filter((e) => e.building_id === building.id);
  const matches = matchPointsToEntrances(points.data ?? [], entrances, ENTRANCE_MATCH_M).filter(
    (m) => m.entrance.building_id === building.id,
  );
  const ofType = (type: AccessibilityPointType) => matches.filter((m) => m.point.type === type);
  const elevators = ofType('elevator');

  return (
    <>
      <ScrollView contentContainerStyle={styles.content} testID="building-info">
        <SampleDataNotice />
        <Text
          ref={nameRef}
          accessibilityRole="header"
          maxFontSizeMultiplier={2}
          style={styles.name}
        >
          {building.name}
        </Text>
        {own.length > 0 && !own.some((e) => e.is_accessible) ? <NoStepFreeWarning /> : null}
        <Entrances
          entrances={own}
          elevatorEntranceIds={new Set(elevators.map((m) => m.entrance.id))}
        />
        {points.data ? (
          <>
            <PointSection
              kind="elevator"
              descriptions={elevators.map((m) => m.point)}
              titleRef={elevatorRef}
            />
            <PointSection kind="wc" descriptions={ofType('accessible_wc').map((m) => m.point)} />
          </>
        ) : (
          <PointsProblem points={points} onRetry={retry} />
        )}
      </ScrollView>
      <View style={styles.footer}>
        <ActionButton
          variant="primary"
          fullWidth
          icon="directions_walk"
          label={t('route.entry.toHere')}
          hint={t('route.entry.toHereHint')}
          onPress={routeHere}
          testID="building-route-here"
        />
      </View>
    </>
  );
}

function BuildingBody({ code }: { code: string }) {
  const { t } = useTranslation();
  const { routeProfile } = useProfile();
  const info = useBuildingInfo(code, routeProfile);
  const points = usePointsInFixedBbox(CAMPUS_BBOX);
  const [retried, setRetried] = useState(false);

  // İlk nokta yanıtı beklenir: kart sırası ekran okuyucunun altında değişmesin.
  const loading = info.isPending || (points.isPending && points.errorUpdateCount === 0);
  // Yalnızca gerçekten yükleme beklendiyse "yüklendi" duyurulur.
  const [waited] = useState(loading);
  const status = loading
    ? t('buildingInfo.loading')
    : info.data && waited
      ? t('buildingInfo.loaded')
      : '';

  const body = loading ? null : renderBody();

  return (
    <>
      {/* Aynı bölge yükleme ve içerik boyunca bağlı; "yüklendi" ekranda görünmez, duyurulur. */}
      <View style={loading ? styles.loading : styles.hidden}>
        <LiveStatus
          text={status}
          busy={loading}
          testID="building-status"
          style={loading ? styles.loadingText : styles.hiddenText}
        />
      </View>
      {body}
    </>
  );

  function renderBody() {
    if (info.data === undefined) {
      return (
        <StateMessage
          text={t('buildingInfo.loadError')}
          focusOnMount={retried}
          testID="building-error"
        >
          <ActionButton
            label={t('common.retry')}
            hint={t('common.retryHint')}
            onPress={() => {
              setRetried(true);
              void info.refetch();
              if (points.isError) void points.refetch();
            }}
            testID="building-retry"
          />
        </StateMessage>
      );
    }
    if (info.data === null) {
      return <StateMessage text={t('buildingInfo.unsupported')} testID="building-unsupported" />;
    }
    return <BuildingContent {...info.data} points={points} focusOnMount={retried} />;
  }
}

// T-110: yola çıkmadan binanın girişleri, asansörü ve engelli WC'si. Bina içi yön tarifi yok.
export default function BuildingInfoScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ code?: string | string[] }>();
  const code = Array.isArray(params.code) ? params.code[0] : params.code;
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('buildingInfo.title')} bordered />
      {code && BUILDING_INFO_CODES.includes(code) ? (
        <BuildingBody code={code} />
      ) : (
        <StateMessage text={t('buildingInfo.unsupported')} testID="building-unsupported" />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  content: { padding: space[4], gap: space[3] },
  name: { ...typography.title, color: colors.text.primary },
  section: { ...typography.headingM, marginTop: space[2], color: colors.text.primary },
  empty: { ...typography.bodyL, color: colors.text.primary },
  loading: { padding: space[4] },
  loadingText: { ...typography.body },
  hidden: { position: 'absolute', width: 1, height: 1, overflow: 'hidden' },
  hiddenText: { color: 'transparent' },
  warning: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[3],
    padding: space[4],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.status.warningBorder,
    backgroundColor: colors.status.warningBg,
  },
  // flexBasis: büyük yazıda metin ikonun altına, tam genişliğe geçer.
  warningText: {
    ...typography.bodyLStrong,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 200,
    color: colors.status.warningText,
  },
  expand: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
  },
  expandText: { ...typography.button, flexShrink: 1, color: colors.text.primary },
  footer: {
    padding: space[4],
    borderTopWidth: stroke.default,
    borderTopColor: colors.border.subtle,
  },
});
