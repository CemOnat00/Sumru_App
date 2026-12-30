import * as Location from 'expo-location';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { FormButton } from '@/components/FormButton';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { InfoStrip } from '@/components/InfoStrip';
import { MapControls, SumruMap, type SumruMapHandle } from '@/components/map';
import { LiveStatus } from '@/components/route/LiveStatus';
import { RouteFixtureBanner } from '@/components/route/RouteFixtureBanner';
import { RouteProfileLine } from '@/components/route/RouteProfileLine';
import { StepRow } from '@/components/route/StepRow';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { StatusBanner } from '@/components/StatusBanner';
import { isFixtureSource } from '@/config/data-source';
import { locationMessageKey } from '@/location/useForegroundLocationStatus';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { errorMessageKey } from '@/points/errors';
import { isPermanentRouteError } from '@/route/errors';
import { useBuildingInfoCode, useLacksAccessibleEntrance } from '@/route/hooks';
import { useRouteExits, stringParams } from '@/route/navigation';
import { buildStepA11yText } from '@/route/step-text';
import { summaryTexts } from '@/route/summary';
import { useRouteResult } from '@/route/useRouteResult';
import { colors, minTarget, radius, size, space, stroke, typography } from '@/theme/tokens';

const SHEET_MAX_HEIGHT_RATIO = 0.5;
// Ayrıntılar açıkken kart büyür; haritanın en az yüksekliği (styles.map) yine korunur.
const SHEET_MAX_HEIGHT_RATIO_EXPANDED = 0.75;
// WCAG 1.4.4: bu ölçeğin üstünde ekran tek ScrollView olur, harita küçük sabit yükseklikte kalır.
const LARGE_FONT_SCALE = 1.5;
const SMALL_MAP_HEIGHT = 320;
// Dikey harita denetimleri (3 düğme, aralıklar, alt boşluk) ve atıfın çevresi; atıf satırı ayrıca
// yazı ölçeğiyle (SumruMap'te en çok 1,5) büyür. Harita bundan alçaksa denetimler yan yana dizilir.
const VERTICAL_CONTROLS_HEIGHT = 3 * size.mapControl + 3 * space[2] + 16;
const ATTRIBUTION_LINE_HEIGHT = 18;
const ATTRIBUTION_MAX_FONT_SCALE = 1.5;
const NO_ROUTE_KEY = 'route.error.no_route';

// C4-C5-C7: rota hesaplanır (yükleniyor), özet + harita çizgisi ya da "rota bulunamadı".
// Okuma sırası: metin özeti (sheet) önce, harita sonra (ağaçta önce gelir; görsel sıra column-reverse).
export default function RouteResultScreen() {
  const { t } = useTranslation();
  const push = useGuardedPush();
  const { height, fontScale } = useWindowDimensions();
  const largeText = fontScale > LARGE_FONT_SCALE;
  const {
    destination,
    hasSelection,
    start,
    locating,
    locateFailed,
    query,
    routeProfile,
    locationStatus,
    params,
  } = useRouteResult();
  const lacksEntrance = useLacksAccessibleEntrance(destination, routeProfile);
  const infoCode = useBuildingInfoCode(destination);
  const { changeStart, changeDestination } = useRouteExits(params);
  const mapRef = useRef<SumruMapHandle>(null);
  const [retried, setRetried] = useState(false);
  // Alt kart: kapalıyken başlık, özet ve "Adımları göster"; açıkken ayrıntılar. Büyük yazıda
  // (zaten tek ScrollView, kaydırarak okunur) varsayılan açık: gizli içerik aramak zorunda kalınmaz.
  // Kullanıcı seçimi sonrası ölçek değişse de seçim korunur.
  const [expandedChoice, setExpandedChoice] = useState<boolean | null>(null);
  const expanded = expandedChoice ?? largeText;
  // Aç/kapat sonrası kart, yeni içerik boyutu belli olunca kaydırılır: açılınca ayrıntıların
  // başına (düğme görünür kalır), kapanınca en başa.
  const sheetRef = useRef<ScrollViewInstance>(null);
  const cardY = useRef(0);
  const toggleY = useRef(0);
  const pendingScroll = useRef<'details' | 'top' | null>(null);
  const toggleDetails = () => {
    // Büyük yazıda alt kart yok (tek ScrollView): bayrak sonraki normal düzene sarkmasın.
    if (!largeText) pendingScroll.current = expanded ? 'top' : 'details';
    setExpandedChoice(!expanded);
  };
  const scrollAfterToggle = () => {
    const target = pendingScroll.current;
    if (!target) return;
    pendingScroll.current = null;
    const y = target === 'top' ? 0 : cardY.current + toggleY.current;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) =>
      sheetRef.current?.scrollTo({ y, animated: !reduce }),
    );
  };
  const [mapHeight, setMapHeight] = useState(0);
  const compactMap =
    mapHeight > 0 &&
    mapHeight <
      VERTICAL_CONTROLS_HEIGHT +
        ATTRIBUTION_LINE_HEIGHT * Math.min(fontScale, ATTRIBUTION_MAX_FONT_SCALE);
  // "Konumuma git" konumu alamazsa görünen metin; her basışta yeniden bağlanır (odak + duyuru).
  const [locateNotice, setLocateNotice] = useState<{ key: string; n: number } | null>(null);

  const route = query.data;
  // routeLine yalnızca çizgi (uzunluk + uç koordinatlar) ya da etiketler değişince yeniden kurulur;
  // aynı rotanın yeniden render'ı haritayı rotaya geri sıçratmasın (SumruMap değişimde sığdırır).
  const polyline = route?.polyline;
  const polylineKey = polyline
    ? `${polyline.length}|${polyline[0]?.latitude},${polyline[0]?.longitude}|${polyline[polyline.length - 1]?.latitude},${polyline[polyline.length - 1]?.longitude}`
    : null;
  const startName = start?.name;
  const destinationName = destination?.name;
  const routeLine = useMemo(
    () =>
      polyline && startName && destinationName
        ? {
            coordinates: polyline,
            startLabel: t('route.result.startMarker', { name: startName }),
            endLabel: t('route.result.endMarker', { name: destinationName }),
          }
        : undefined,
    // polyline kimliği yerine anahtarı izlenir (bilerek).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [polylineKey, startName, destinationName, t],
  );

  const handleZoomIn = useCallback(() => mapRef.current?.zoomIn(), []);
  const handleZoomOut = useCallback(() => mapRef.current?.zoomOut(), []);
  const handleLocate = useCallback(async () => {
    const notice = (key: string) => setLocateNotice((p) => ({ key, n: (p?.n ?? 0) + 1 }));
    const unavailable =
      locationMessageKey(locationStatus) ??
      (locationStatus === 'pending' ? 'map.location.pending' : null);
    if (unavailable) return notice(unavailable);
    try {
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLocateNotice(null);
      mapRef.current?.animateTo({ latitude: p.coords.latitude, longitude: p.coords.longitude });
    } catch {
      notice('map.location.error');
    }
  }, [locationStatus]);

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

  const infoButton = infoCode ? (
    <ActionButton
      label={t('buildingInfo.title')}
      hint={t('buildingInfo.openHint')}
      onPress={() => push({ pathname: '/building/[code]', params: { code: infoCode } })}
      testID="result-building-info"
    />
  ) : null;

  let sheet;
  if (!hasSelection || !destination) {
    sheet = (
      <StateMessage text={t('route.result.missing')} flush testID="result-missing">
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
          testID="result-missing-action"
        />
      </StateMessage>
    );
  } else {
    // Tek durum bölgesi (LiveStatus) yükleniyor -> özet boyunca bağlı kalır; bitince duyurulur.
    const errorKey =
      !locating && !locateFailed && query.isError ? errorMessageKey(query.error) : null;
    const noRoute = errorKey === NO_ROUTE_KEY;
    const ready = Boolean(!locating && !locateFailed && route && start);
    let status = {
      text: '',
      label: undefined as string | undefined,
      busy: false,
      id: 'result-status',
    };
    let readyBlock = null;
    const entranceWarning =
      ready && !errorKey && lacksEntrance
        ? t(infoCode ? 'route.noAccessibleEntranceInfo' : 'route.noAccessibleEntrance')
        : null;
    if (locating) {
      status = {
        text: t('route.result.locating'),
        label: undefined,
        busy: true,
        id: 'result-locating',
      };
    } else if (!locateFailed && !errorKey && !ready) {
      status = {
        text: t('route.result.loading'),
        label: undefined,
        busy: true,
        id: 'result-loading',
      };
    } else if (ready && route && start) {
      const { visible, spoken } = summaryTexts(route, t);
      const first = route.written_steps[0];
      const firstSpoken = first ? buildStepA11yText(first, t) : null;
      const readyLabel = firstSpoken
        ? t('route.result.ready', { summary: spoken, step: firstSpoken })
        : t('route.result.readyNoStep', { summary: spoken });
      status = route.already_at_destination
        ? {
            text: t('route.result.alreadyThere'),
            label: t('route.result.alreadyThere'),
            busy: false,
            id: 'result-already',
          }
        : { text: visible, label: readyLabel, busy: false, id: 'result-summary-text' };
      const showStepsButton = route.already_at_destination ? null : (
        <FormButton
          variant="primary"
          label={t('route.result.showSteps')}
          hint={t('route.result.showStepsHint')}
          onPress={showSteps}
          testID="result-show-steps"
        />
      );
      readyBlock = (
        <>
          {showStepsButton}
          {infoButton}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(expanded ? 'route.result.toggleHide' : 'route.result.toggleShow')}
            accessibilityHint={t(
              expanded ? 'route.result.toggleHideHint' : 'route.result.toggleShowHint',
            )}
            accessibilityState={{ expanded }}
            onPress={toggleDetails}
            onLayout={(e) => {
              toggleY.current = e.nativeEvent.layout.y;
            }}
            style={styles.toggle}
            testID="result-toggle"
          >
            <Text maxFontSizeMultiplier={2} style={styles.toggleText}>
              {t(expanded ? 'route.result.toggleHide' : 'route.result.toggleShow')}
            </Text>
            <MaterialIcon
              name={expanded ? 'expand_less' : 'expand_more'}
              size={24}
              color={colors.icon.primary}
            />
          </Pressable>
          {expanded ? (
            <>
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
              {changeButtons}
            </>
          ) : null}
        </>
      );
    }

    let problem = null;
    if (locateFailed) {
      problem = (
        <StateMessage text={t('route.result.locateFailed')} flush testID="result-locate-failed">
          {changeButtons}
        </StateMessage>
      );
    } else if (errorKey) {
      const permanent = isPermanentRouteError(errorKey);
      problem = (
        <StateMessage
          text={t(errorKey)}
          focusOnMount={retried}
          flush
          testID={noRoute ? 'result-no-route-reason' : 'result-error'}
        >
          {permanent ? null : (
            <ActionButton
              label={t('common.retry')}
              hint={t('common.retryHint')}
              onPress={() => {
                setRetried(true);
                void query.refetch();
              }}
              testID="result-retry"
            />
          )}
          {changeButtons}
        </StateMessage>
      );
    }

    sheet = (
      <View
        style={styles.card}
        onLayout={(e) => {
          cardY.current = e.nativeEvent.layout.y;
        }}
        testID={noRoute ? 'result-no-route' : ready ? 'result-summary' : undefined}
      >
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={2}
          style={styles.title}
          testID="result-title"
        >
          {noRoute ? t('route.result.noRouteTitle') : destination.name}
        </Text>
        <RouteProfileLine />
        <LiveStatus
          text={status.text}
          label={status.label}
          announceAlso={
            entranceWarning ? `${t('common.status.warning')} ${entranceWarning}` : undefined
          }
          busy={status.busy}
          tick={query.dataUpdatedAt}
          testID={status.id}
          style={styles.summary}
        />
        <StatusBanner
          variant="warning"
          message={entranceWarning}
          testID="result-entrance-warning"
        />
        {readyBlock}
        {problem}
        {/* Rota yokken (yükleniyor, hata) de erişilebilir; rota varken readyBlock içindedir. */}
        {readyBlock ? null : infoButton}
      </View>
    );
  }

  const content = (
    <>
      {locateNotice ? (
        <StateMessage
          key={locateNotice.n}
          text={t(locateNotice.key)}
          focusOnMount
          flush
          testID="result-locate-notice"
        />
      ) : null}
      {sheet}
    </>
  );

  const map = (
    <SumruMap
      ref={mapRef}
      accessibilityLabel={routeLine ? t('route.result.mapLabel') : t('route.result.mapLabelEmpty')}
      routeLine={routeLine}
      atScreenBottom={false}
      showsUserLocation={locationStatus === 'granted'}
      controlsInRow={compactMap}
    >
      <MapControls
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onLocate={handleLocate}
        locateAvailable={locationStatus === 'granted'}
        horizontal={compactMap}
      />
    </SumruMap>
  );

  // Şerit yoksa sarmalayıcı da yok: harita başlık çizgisine bitişir.
  const fixtureBanner = isFixtureSource() ? (
    <View style={styles.banner} testID="result-banner">
      <RouteFixtureBanner />
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('route.result.title')} />
      {largeText ? (
        <ScrollView testID="result-scroll" contentContainerStyle={styles.largeContent}>
          {fixtureBanner}
          <View style={styles.sheetContent}>{content}</View>
          <View style={styles.smallMap} testID="result-map-small">
            {map}
          </View>
        </ScrollView>
      ) : (
        <>
          {fixtureBanner}
          {/* Metin özeti ağaçta önce (ekran okuyucu önce okur); column-reverse ile görsel olarak altta. */}
          <View style={styles.body}>
            <ScrollView
              ref={sheetRef}
              onContentSizeChange={scrollAfterToggle}
              style={[
                styles.sheet,
                {
                  maxHeight:
                    height * (expanded ? SHEET_MAX_HEIGHT_RATIO_EXPANDED : SHEET_MAX_HEIGHT_RATIO),
                },
              ]}
              contentContainerStyle={styles.sheetContent}
              testID="result-sheet"
            >
              {content}
            </ScrollView>
            <View
              style={styles.map}
              onLayout={(e) => setMapHeight(e.nativeEvent.layout.height)}
              testID="result-map"
            >
              {map}
            </View>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  banner: { paddingHorizontal: space[4], paddingVertical: space[2] },
  body: { flex: 1, flexDirection: 'column-reverse' },
  map: { flex: 1, minHeight: 160, overflow: 'hidden' },
  smallMap: { height: SMALL_MAP_HEIGHT },
  largeContent: { paddingBottom: space[4] },
  sheet: {
    flexGrow: 0,
    borderTopWidth: stroke.default,
    borderTopColor: colors.border.subtle,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: colors.bg.surface,
  },
  sheetContent: { padding: space[4], gap: space[2] },
  card: { gap: space[3] },
  toggle: {
    minHeight: minTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
  },
  toggleText: { ...typography.label, color: colors.text.link, textDecorationLine: 'underline' },
  title: { ...typography.title, color: colors.text.primary },
  summary: { ...typography.label, fontSize: 17 },
  fromTo: { ...typography.note, color: colors.text.secondary },
  preview: { ...typography.note, color: colors.text.secondary },
});
