import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import MapView, { Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DEFAULT_REGION } from '@/config/default-region';
import { MARKER_GROUP_DISTANCE_M } from '@/config/map-markers';
import { isGoogleMapsConfigured } from '@/config/maps';
import { colors, size } from '@/theme/tokens';

import { clampPadding, regionContains, regionFromBounds, withMinSpan } from './camera';
import { groupMarkers } from './group-markers';
import { MapPointMarker } from './MapPointMarker';
import { groupedMarkerWidth } from './PointMarkerView';
import { RouteEndMarker } from './RouteEndMarker';
import type { MapCoordinate, MapRegion, SumruMapProps } from './types';

const ROUTE_COLOR = colors.action.primary;
const ROUTE_WIDTH = 6;
// Beyaz kenarlık: çizgi altlıktan renge bağlı kalmadan ayrılır.
const ROUTE_CASING_COLOR = colors.border.onMap;
const ROUTE_CASING_WIDTH = 10;
const ROUTE_FIT_PADDING_POINTS = 56;
// Görünmez harita açıklamasının yüksekliği (ekran okuyucu odağı için sıfır olamaz).
const CAPTION_HEIGHT = 24;

// WCAG 1.4.4: metin %200'e kadar büyüyebilmeli.
const OVERLAY_MAX_FONT_SCALE = 2;
const ZOOM_ANIMATION_MS = 250;
// Animasyon sürerken gelen onRegionChangeComplete olayları (ara/iptal edilen animasyonlar)
// hedef bölgeyi ezmesin diye, animasyon süresi + bu pay kadar yok sayılır.
const REGION_EVENT_GRACE_MS = 150;
// Yakınlaştırma sınırları (derece cinsinden görünür alan).
const MIN_DELTA = 0.0005;
const MAX_DELTA = 90;

// Uygulamada react-native-maps'e dokunan TEK dosya (ESLint ile zorunlu).
function SumruMapComponent({
  accessibilityLabel,
  accessibilityHint,
  initialRegion = DEFAULT_REGION,
  polyline,
  routeLine,
  markers,
  children,
  ref,
  showsUserLocation = false,
  mapPadding,
  onRegionChange,
  onUserGesture,
  onMarkerPress,
  focusedMarkerId,
  testID,
}: SumruMapProps) {
  const { t } = useTranslation();
  const googleConfigured = isGoogleMapsConfigured();
  const mapRef = useRef<MapView>(null);
  const { fontScale } = useWindowDimensions();
  // İlk bağlanıştaki başlangıç bölgesi; prop sonradan değişse de (konum seçme) sabit kalır.
  const [startRegion] = useState<MapRegion>(initialRegion);
  // Hedef bölge; art arda basışlar animasyon bitmeden de doğru birikir.
  const regionRef = useRef<MapRegion>(startRegion);
  // Kamera doğrulanana kadar (bkz. handleMapReady) bölge olayları yok sayılır.
  const cameraChecked = useRef(false);
  const pendingFit = useRef<{ coordinates: readonly MapCoordinate[]; minDelta: number } | null>(
    null,
  );
  // Sığdırma kenar boşlukları için ölçülen boyutlar.
  const mapSize = useRef({ width: 0, height: 0 });
  const bottomAreaHeight = useRef(0);
  const handleContainerLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    mapSize.current = { width, height };
  }, []);
  const handleBottomAreaLayout = useCallback((e: LayoutChangeEvent) => {
    bottomAreaHeight.current = e.nativeEvent.layout.height;
  }, []);
  const ignoreRegionEventsUntil = useRef(0);
  // Harita hazır olmadan gelen odak hedefi kaybolmasın: hazır olunca uygulanır.
  const mapReady = useRef(false);
  const applyPending = useRef<() => void>(() => {});
  const pendingTarget = useRef<{ c: MapCoordinate; maxDelta?: number } | null>(null);

  // Hareketi azalt açıksa animasyon süresi 0 (WCAG 2.3.3).
  const reduceMotion = useRef(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => {
        if (active) reduceMotion.current = v;
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => {
      reduceMotion.current = v;
    });
    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  // Hedef bölgeye animasyon; hedef bölge hemen kaydedilir, animasyon ortası olaylar yok sayılır.
  const go = useCallback((region: MapRegion, animated = true) => {
    const duration = !animated || reduceMotion.current ? 0 : ZOOM_ANIMATION_MS;
    regionRef.current = region;
    ignoreRegionEventsUntil.current = Date.now() + duration + REGION_EVENT_GRACE_MS;
    mapRef.current?.animateToRegion(region, duration);
  }, []);

  const nativeMapPadding = useMemo(
    () => ({
      top: mapPadding?.top ?? 0,
      right: mapPadding?.right ?? 0,
      bottom: mapPadding?.bottom ?? 0,
      left: mapPadding?.left ?? 0,
    }),
    [mapPadding?.top, mapPadding?.right, mapPadding?.bottom, mapPadding?.left],
  );
  const mapPaddingRef = useRef(nativeMapPadding);
  useEffect(() => {
    mapPaddingRef.current = nativeMapPadding;
  }, [nativeMapPadding]);
  const hasControls = Boolean(children);

  // Koordinatların hepsini görünür yapar. Hedef bölge önceden bilinmediği için olay yok sayma
  // penceresi kapatılır: sığdırma bitince gelen onRegionChangeComplete bölge durumunu günceller
  // (yakınlaştır/uzaklaştır sığdırılmış görünümden devam eder). Alt kenarda alt alan (denetimler,
  // atıf), sağda denetim genişliği boş bırakılır. edgePadding iki platformda da point/dp'dir
  // (react-native-maps Android'de yoğunlukla kendisi çarpar).
  const applyFit = useCallback(
    (coordinates: readonly MapCoordinate[], animated = true) => {
      const base = ROUTE_FIT_PADDING_POINTS;
      const edgePadding = clampPadding(
        {
          top: base,
          left: base,
          right: base + (hasControls ? size.mapControl : 0),
          bottom: base + bottomAreaHeight.current,
        },
        mapSize.current,
        mapPaddingRef.current,
      );
      ignoreRegionEventsUntil.current = 0;
      mapRef.current?.fitToCoordinates(
        coordinates.map((c) => ({ latitude: c.latitude, longitude: c.longitude })),
        { edgePadding, animated: animated && !reduceMotion.current },
      );
    },
    [hasControls],
  );

  useImperativeHandle(ref, () => {
    const zoomBy = (factor: number) => {
      pendingFit.current = null;
      const r = regionRef.current;
      go({
        ...r,
        latitudeDelta: Math.min(MAX_DELTA, Math.max(MIN_DELTA, r.latitudeDelta * factor)),
        longitudeDelta: Math.min(MAX_DELTA, Math.max(MIN_DELTA, r.longitudeDelta * factor)),
      });
    };
    const applyTarget = (c: MapCoordinate, maxDelta?: number) => {
      const r = regionRef.current;
      go({
        ...r,
        latitude: c.latitude,
        longitude: c.longitude,
        latitudeDelta: maxDelta ? Math.min(r.latitudeDelta, maxDelta) : r.latitudeDelta,
        longitudeDelta: maxDelta ? Math.min(r.longitudeDelta, maxDelta) : r.longitudeDelta,
      });
    };
    const fitNow = (coordinates: readonly MapCoordinate[], minDelta: number) =>
      applyFit(withMinSpan(coordinates, minDelta), false);
    applyPending.current = () => {
      const p = pendingTarget.current;
      pendingTarget.current = null;
      if (p) applyTarget(p.c, p.maxDelta);
      const fit = pendingFit.current;
      pendingFit.current = null;
      if (fit) fitNow(fit.coordinates, fit.minDelta);
    };
    return {
      zoomIn: () => zoomBy(0.5),
      zoomOut: () => zoomBy(2),
      fitTo: (coordinates: readonly MapCoordinate[], options: { minDelta: number }) => {
        if (coordinates.length === 0) return;
        if (!cameraChecked.current) {
          pendingFit.current = { coordinates, minDelta: options.minDelta };
          return;
        }
        fitNow(coordinates, options.minDelta);
      },
      animateTo: (c: MapCoordinate, options?: { maxDelta?: number }) => {
        pendingFit.current = null;
        if (!mapReady.current) {
          pendingTarget.current = { c, maxDelta: options?.maxDelta };
          return;
        }
        applyTarget(c, options?.maxDelta);
      },
    };
  }, [go, applyFit]);

  const reportRegion = useCallback(
    (region: MapRegion) => {
      const next = {
        latitude: region.latitude,
        longitude: region.longitude,
        latitudeDelta: region.latitudeDelta,
        longitudeDelta: region.longitudeDelta,
      };
      if (Date.now() >= ignoreRegionEventsUntil.current) regionRef.current = next;
      onRegionChange?.(next);
    },
    [onRegionChange],
  );
  const handleRegionChangeComplete = useCallback(
    (region: MapRegion, details?: { isGesture?: boolean }) => {
      if (!cameraChecked.current) return;
      if (details?.isGesture) onUserGesture?.();
      reportRegion(region);
    },
    [reportRegion, onUserGesture],
  );

  const routeCoordinates = useMemo(
    () =>
      routeLine && routeLine.coordinates.length >= 2
        ? routeLine.coordinates.map((c) => ({ latitude: c.latitude, longitude: c.longitude }))
        : null,
    [routeLine],
  );

  const routeCoordinatesRef = useRef(routeCoordinates);
  useEffect(() => {
    routeCoordinatesRef.current = routeCoordinates;
  }, [routeCoordinates]);
  // Rota değişince çizgiye sığdırılır (harita hazırsa); ilk sığdırma haritanın hazır olmasından
  // ve görünür alanın okunmasından sonra handleMapReady'de yapılır.
  useEffect(() => {
    if (mapReady.current && routeCoordinates) applyFit(routeCoordinates);
  }, [routeCoordinates, applyFit]);

  // Harita hazır olunca ilk görünür alan gerçek sınırlardan okunur (başlangıç bölgesi yalnızca
  // tahmindir; mapPadding ve ekran oranı görünür alanı değiştirir). Görünür alan başlangıç
  // merkezini içermiyorsa kamera yanlış açılmıştır (sıfır boyutlu ilk yerleşim): başlangıç bölgesi
  // animasyonsuz yeniden uygulanır ve yanlış bölge dışarı bildirilmez. Okunamazsa başlangıç
  // bölgesi kalır.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const handleMapReady = useCallback(() => {
    mapReady.current = true;
    void mapRef.current
      ?.getMapBoundaries()
      .then(({ northEast, southWest }) => {
        if (!mounted.current) return;
        cameraChecked.current = true;
        const visible = regionFromBounds(northEast, southWest);
        if (regionContains(visible, startRegion)) reportRegion(visible);
        else go(startRegion, false);
      })
      .catch(() => {})
      .then(() => {
        if (!mounted.current) return;
        cameraChecked.current = true;
        applyPending.current();
        // Sığdırma, görünür alan okunduktan sonra: okuma sığdırma animasyonunun ortasına denk gelmesin.
        if (routeCoordinatesRef.current) applyFit(routeCoordinatesRef.current);
      });
  }, [reportRegion, applyFit, go, startRegion]);

  const polylineCoordinates = useMemo(
    () =>
      polyline && polyline.length >= 2
        ? polyline.map((c) => ({ latitude: c.latitude, longitude: c.longitude }))
        : null,
    [polyline],
  );

  const groups = useMemo(
    () => groupMarkers(markers?.filter((m) => m.kind) ?? [], MARKER_GROUP_DISTANCE_M),
    [markers],
  );

  const markerElements = useMemo(
    () =>
      markers?.map((m) => {
        const kindLabel = m.kind ? t(`points.type.${m.kind}`) : undefined;
        const pending = m.status === 'pending';
        const name = m.title?.trim();
        // Etiket: özel etiket > "Tür, ad" (ad boşsa yalnızca tür) > title. Onay bekleyen
        // noktada "onay bekliyor" eki her durumda eklenir.
        let accessibilityLabel =
          m.accessibilityLabel ??
          (kindLabel
            ? name
              ? t('points.a11yLabel', { type: kindLabel, name })
              : kindLabel
            : m.title);
        if (pending && accessibilityLabel) {
          accessibilityLabel = t('points.a11yLabelPending', { label: accessibilityLabel });
        }
        const slot = groups.get(m.id);
        return (
          <MapPointMarker
            // Görünümü etkileyen alanlar (yazı ölçeği dahil) key'de: değişince Marker yeniden
            // bağlanır ve bitmap'i yeniden çizilir (bkz. MapPointMarker).
            key={`${m.id}|${m.kind ?? ''}|${m.status ?? ''}|${accessibilityLabel ?? ''}|${fontScale}|${slot?.index ?? 0}/${slot?.size ?? 1}`}
            groupIndex={slot?.index}
            groupSize={slot?.size}
            width={slot ? groupedMarkerWidth(fontScale) : undefined}
            focused={m.id === focusedMarkerId}
            marker={m}
            accessibilityLabel={accessibilityLabel}
            kindLabel={kindLabel}
            pendingLabel={pending ? t('points.status.pending') : undefined}
            onPress={onMarkerPress}
          />
        );
      }),
    [markers, t, fontScale, onMarkerPress, groups, focusedMarkerId],
  );

  return (
    <View style={styles.container} testID={testID} onLayout={handleContainerLayout}>
      {/*
        Okuma sırası: harita açıklaması, atıf, sonra harita. Etiket MapView'a/sarmalayıcıya
        verilmez (işaretçilere erişim kapanırdı); ayrı bir öğede durur. Açıklama yalnızca ekran
        okuyucu içindir: görünür metin ve zemin çizilmez (harita içeriğini örtmesin).
      */}
      <SafeAreaView
        edges={['bottom']}
        style={styles.bottomArea}
        pointerEvents="box-none"
        onLayout={handleBottomAreaLayout}
        testID="map-bottom-area"
      >
        {children ? (
          <View style={styles.controls} pointerEvents="box-none">
            {children}
          </View>
        ) : null}
        <View
          accessible
          accessibilityRole="text"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          pointerEvents="none"
          // Android boş görünümü yerleşimden atmasın (atarsa ekran okuyucu bulamaz).
          collapsable={false}
          style={styles.caption}
          testID="map-label"
        />
        {__DEV__ && !googleConfigured ? (
          <View style={styles.noKey} accessible accessibilityRole="alert">
            <Text maxFontSizeMultiplier={OVERLAY_MAX_FONT_SCALE} style={styles.overlayText}>
              {t('map.noKey')}
            </Text>
          </View>
        ) : null}
        <Text
          maxFontSizeMultiplier={OVERLAY_MAX_FONT_SCALE}
          style={[styles.overlayText, styles.attribution]}
        >
          {t('map.attribution')}
        </Text>
      </SafeAreaView>
      <MapView
        ref={mapRef}
        style={styles.map}
        // Anahtar yokken Google sağlayıcısı istenirse iOS'ta native çökme olur; bu yüzden koşullu.
        provider={googleConfigured ? PROVIDER_GOOGLE : undefined}
        initialRegion={startRegion}
        showsUserLocation={showsUserLocation}
        // Google'ın kendi konum düğmesi kapalı; yerine MapControls (48 pt) kullanılır.
        showsMyLocationButton={false}
        mapPadding={nativeMapPadding}
        toolbarEnabled={false}
        onMapReady={handleMapReady}
        onRegionChangeComplete={handleRegionChangeComplete}
      >
        {routeCoordinates ? (
          <>
            <Polyline
              coordinates={routeCoordinates}
              strokeColor={ROUTE_CASING_COLOR}
              strokeWidth={ROUTE_CASING_WIDTH}
              zIndex={1}
              testID="route-casing"
            />
            <Polyline
              coordinates={routeCoordinates}
              strokeColor={ROUTE_COLOR}
              strokeWidth={ROUTE_WIDTH}
              zIndex={2}
              testID="route-line"
            />
            <RouteEndMarker
              kind="start"
              coordinate={routeCoordinates[0]}
              accessibilityLabel={routeLine?.startLabel ?? ''}
            />
            <RouteEndMarker
              kind="end"
              coordinate={routeCoordinates[routeCoordinates.length - 1]}
              accessibilityLabel={routeLine?.endLabel ?? ''}
            />
          </>
        ) : null}
        {polylineCoordinates ? (
          <Polyline
            coordinates={polylineCoordinates}
            strokeColor={ROUTE_COLOR}
            strokeWidth={ROUTE_WIDTH}
          />
        ) : null}
        {markerElements}
      </MapView>
    </View>
  );
}

export const SumruMap = memo(SumruMapComponent);

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { ...StyleSheet.absoluteFill },
  bottomArea: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
    elevation: 1,
    flexDirection: 'column',
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  controls: {
    alignSelf: 'flex-end',
  },
  caption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: CAPTION_HEIGHT,
  },
  noKey: {
    alignSelf: 'stretch',
    marginTop: 8,
    padding: 8,
    borderRadius: 6,
    backgroundColor: colors.bg.surface,
  },
  attribution: {
    alignSelf: 'flex-end',
    marginTop: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: colors.bg.surface,
  },
  overlayText: {
    fontSize: 14,
    color: colors.text.primary,
  },
});
