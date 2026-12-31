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
import { MARKER_GROUP_DISTANCE_M, MARKERS_PER_ROW } from '@/config/map-markers';
import { isGoogleMapsConfigured } from '@/config/maps';
import { colors, size, space } from '@/theme/tokens';

import {
  clampPadding,
  fitBasePadding,
  regionContains,
  regionFromBounds,
  withMinSpan,
} from './camera';
import { groupMarkers } from './group-markers';
import { MapPointMarker } from './MapPointMarker';
import { groupedMarkerWidth } from './PointMarkerView';
import { ROUTE_END_MARKER_SIZE, RouteEndMarker } from './RouteEndMarker';
import type { MapCoordinate, MapRegion, SumruMapProps } from './types';

const ROUTE_COLOR = colors.action.primary;
const ROUTE_WIDTH = 6;
// Beyaz kenarlık: çizgi altlıktan renge bağlı kalmadan ayrılır.
const ROUTE_CASING_COLOR = colors.border.onMap;
const ROUTE_CASING_WIDTH = 10;
// Sol alttaki Google logosu için ayrılan boşluk: atıf (büyük yazıda satır kırarak) onu örtmez.
const GOOGLE_LOGO_WIDTH = 80;
// onMapReady ya da getMapBoundaries hiç sonuçlanmazsa bölge olayları en çok bu kadar yutulur.
const CAMERA_CHECK_TIMEOUT_MS = 3000;
// Sığdırmada kaydırılmış (gruplu) işaretçinin kenarla arasında kalan pay.
const MARKER_EDGE_GAP = 4;
// Görünmez harita açıklamasının yüksekliği (ekran okuyucu odağı için sıfır olamaz).
const CAPTION_HEIGHT = 24;

// WCAG 1.4.4: metin %200'e kadar büyüyebilmeli.
const OVERLAY_MAX_FONT_SCALE = 2;
// Ekranın altına değmeyen (küçük) haritada atıf tek satırda kalsın, iğnenin altını kapatmasın.
const INNER_ATTRIBUTION_MAX_FONT_SCALE = 1.5;
const ZOOM_ANIMATION_MS = 250;
// Animasyon sürerken gelen onRegionChangeComplete olayları (ara/iptal edilen animasyonlar)
// hedef bölgeyi ezmesin diye, animasyon süresi + bu pay kadar yok sayılır.
const REGION_EVENT_GRACE_MS = 150;
// Yakınlaştırma sınırları (derece cinsinden görünür alan).
const MIN_DELTA = 0.0005;
const MAX_DELTA = 90;

// Alt alanın yan dolgusu; yan yana denetim sırasının sığdırmada kapladığı genişliğe girer.
const BOTTOM_AREA_PAD = 8;
// Yan yana düzen: 3 düğme, 2 aralık ve yan dolgu.
const CONTROL_ROW_WIDTH = 3 * size.mapControl + 2 * space[2] + BOTTOM_AREA_PAD;
// Uçtaki işaretçi tam görünsün: yarısı + 4 pt.
const ROUTE_MARKER_PAD = ROUTE_END_MARKER_SIZE / 2 + 4;
// Yan yana düzende sağ boşluk haritanın yarısını geçebilir; kırpılırsa sıra rotayı yine örterdi.
const ROW_MAX_PADDING_RATIO = 0.75;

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
  onUserGestureStart,
  atScreenBottom = true,
  onMarkerPress,
  focusedMarkerId,
  controlsInRow = false,
  testID,
}: SumruMapProps) {
  const { t } = useTranslation();
  const googleConfigured = isGoogleMapsConfigured();
  const mapRef = useRef<MapView>(null);
  const { fontScale, width: windowWidth } = useWindowDimensions();
  // İlk bağlanıştaki başlangıç bölgesi; prop sonradan değişse de (konum seçme) sabit kalır.
  const [startRegion] = useState<MapRegion>(initialRegion);
  // Hedef bölge; art arda basışlar animasyon bitmeden de doğru birikir.
  const regionRef = useRef<MapRegion>(startRegion);
  // Kamera doğrulanana kadar (bkz. handleMapReady) bölge olayları yok sayılır.
  const cameraChecked = useRef(false);
  const pendingFit = useRef<{ coordinates: readonly MapCoordinate[]; minDelta: number } | null>(
    null,
  );
  // Son sığdırılan koordinatlar: harita boyutu değişince yeniden sığdırılır. Kullanıcı haritayı
  // devraldıysa (parmak, yakınlaştırma düğmesi, animateTo) null olur.
  const lastFit = useRef<readonly MapCoordinate[] | null>(null);
  const userMoved = useRef(false);
  // En batıdaki ve en doğudaki işaretçinin yana taşması; o uçta grup yoksa 0 (tekil işaretçiyi
  // taban boşluk karşılar).
  const sideOverhang = useRef({ left: 0, right: 0 });
  // Kamera kodla her oynatıldığında artar.
  const moveCount = useRef(0);
  // Sığdırma kenar boşlukları için ölçülen boyutlar.
  const mapSize = useRef({ width: 0, height: 0 });
  // Alt alanın yüksekliği ve atfın (varsa anahtar notunun) bu alan içindeki üst kenarı.
  const bottomArea = useRef({ height: 0, infoTop: 0 });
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
    moveCount.current += 1;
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
  const controlsInRowRef = useRef(controlsInRow);

  // Koordinatların hepsini görünür yapar. Hedef bölge önceden bilinmediği için olay yok sayma
  // penceresi kapatılır: sığdırma bitince gelen onRegionChangeComplete bölge durumunu günceller
  // (yakınlaştır/uzaklaştır sığdırılmış görünümden devam eder). Altta yalnızca atıf alanı boş
  // bırakılır; denetimleri sağdaki boşluk korur. edgePadding iki platformda da point/dp'dir
  // (react-native-maps Android'de yoğunlukla kendisi çarpar).
  const applyFit = useCallback(
    (coordinates: readonly MapCoordinate[], animated = true) => {
      const base = fitBasePadding(mapSize.current, mapPaddingRef.current);
      const { height, infoTop } = bottomArea.current;
      // Atıf şeridi: atfın üst kenarından alt alanın sonuna kadar.
      const strip = Math.max(0, height - infoTop);
      // Yan yana sıra sağ alt köşededir: rota onun soluna sığar (sağ boşluk), altta yalnızca atıf.
      const row = hasControls && controlsInRowRef.current;
      const edge = row ? ROUTE_MARKER_PAD : 0;
      const edgePadding = clampPadding(
        {
          top: Math.max(base, edge),
          left: Math.max(base, edge, sideOverhang.current.left),
          right: row
            ? CONTROL_ROW_WIDTH + ROUTE_MARKER_PAD
            : Math.max(base, sideOverhang.current.right) + (hasControls ? size.mapControl : 0),
          bottom: (row ? edge : base) + strip,
        },
        mapSize.current,
        mapPaddingRef.current,
        row ? ROW_MAX_PADDING_RATIO : undefined,
      );
      lastFit.current = coordinates;
      ignoreRegionEventsUntil.current = 0;
      mapRef.current?.fitToCoordinates(
        coordinates.map((c) => ({ latitude: c.latitude, longitude: c.longitude })),
        { edgePadding, animated: animated && !reduceMotion.current },
      );
    },
    [hasControls],
  );
  // Düzen değişince son sığdırma yenilenir. applyFit sabit kalır: kullanıcı haritayı devraldıysa
  // (lastFit boş) rota etkisi kamerayı geri çekmez.
  useEffect(() => {
    if (controlsInRowRef.current === controlsInRow) return;
    controlsInRowRef.current = controlsInRow;
    if (mapReady.current && lastFit.current) applyFit(lastFit.current, false);
  }, [controlsInRow, applyFit]);
  // Alt alan ya da atfın yeri değişince (denetim düzeni) son sığdırma yenilenir. İki yerleşim
  // olayının sırası belli değildir: ikisi de yeniler, sonuncusu güncel değerlerle kalır.
  const updateBottomArea = useCallback(
    (key: 'height' | 'infoTop', value: number) => {
      if (bottomArea.current[key] === value) return;
      bottomArea.current[key] = value;
      if (mapReady.current && lastFit.current) applyFit(lastFit.current, false);
    },
    [applyFit],
  );
  const handleBottomAreaLayout = useCallback(
    (e: LayoutChangeEvent) => updateBottomArea('height', e.nativeEvent.layout.height),
    [updateBottomArea],
  );
  const handleInfoLayout = useCallback(
    (e: LayoutChangeEvent) => updateBottomArea('infoTop', e.nativeEvent.layout.y),
    [updateBottomArea],
  );
  const handleContainerLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      const changed = width !== mapSize.current.width || height !== mapSize.current.height;
      mapSize.current = { width, height };
      if (changed && mapReady.current && lastFit.current) applyFit(lastFit.current, false);
    },
    [applyFit],
  );
  // Kullanıcı (ya da onun adına bir düğme) haritayı devraldı: bekleyen ve saklanan sığdırma düşer.
  const takeOver = useCallback(() => {
    userMoved.current = true;
    lastFit.current = null;
    pendingFit.current = null;
  }, []);

  useImperativeHandle(ref, () => {
    const zoomBy = (factor: number) => {
      takeOver();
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
        // Zaman aşımı denetimi bitirmiş olsa da hazır olmayan haritaya yapılan çağrı kaybolur.
        if (!mapReady.current || !cameraChecked.current) {
          pendingFit.current = { coordinates, minDelta: options.minDelta };
          return;
        }
        fitNow(coordinates, options.minDelta);
      },
      animateTo: (c: MapCoordinate, options?: { maxDelta?: number }) => {
        if (!mapReady.current) {
          // Harita henüz açılmadı: başlangıç bölgesi denetimi yine yapılır, hedef sonra uygulanır.
          pendingFit.current = null;
          lastFit.current = null;
          pendingTarget.current = { c, maxDelta: options?.maxDelta };
          return;
        }
        takeOver();
        applyTarget(c, options?.maxDelta);
      },
    };
  }, [go, applyFit, takeOver]);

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
  // Parmak hareketi kamera denetimini de bitirir: kullanıcının götürdüğü bölge yutulmaz.
  const takeOverByGesture = useCallback(() => {
    takeOver();
    pendingTarget.current = null;
    cameraChecked.current = true;
    ignoreRegionEventsUntil.current = 0;
  }, [takeOver]);
  const handleRegionChangeStart = useCallback(
    (_region: MapRegion, details?: { isGesture?: boolean }) => {
      if (!details?.isGesture) return;
      takeOverByGesture();
      onUserGestureStart?.();
    },
    [takeOverByGesture, onUserGestureStart],
  );
  const handleRegionChangeComplete = useCallback(
    (region: MapRegion, details?: { isGesture?: boolean }) => {
      if (details?.isGesture) {
        takeOverByGesture();
        onUserGesture?.();
      }
      if (!cameraChecked.current) return;
      reportRegion(region);
    },
    [reportRegion, onUserGesture, takeOverByGesture],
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
    if (routeCoordinates) userMoved.current = false;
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
  // Kamera denetimini bitirir: olaylar artık iletilir, harita hazırsa bekleyenler uygulanır.
  const settled = useRef(false);
  const settleCamera = useCallback(() => {
    if (settled.current) return;
    cameraChecked.current = true;
    if (!mapReady.current) return;
    settled.current = true;
    applyPending.current();
    // Sığdırma, görünür alan okunduktan sonra: okuma sığdırma animasyonunun ortasına denk gelmesin.
    if (routeCoordinatesRef.current && !userMoved.current) applyFit(routeCoordinatesRef.current);
  }, [applyFit]);
  useEffect(() => {
    const id = setTimeout(settleCamera, CAMERA_CHECK_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [settleCamera]);
  const handleMapReady = useCallback(() => {
    mapReady.current = true;
    const movesAtReady = moveCount.current;
    void mapRef.current
      ?.getMapBoundaries()
      .then(({ northEast, southWest }) => {
        // Okuma sürerken harita oynatıldıysa bu sınırlar eskidir: başlangıç bölgesi uygulanmaz.
        const moved = userMoved.current || moveCount.current !== movesAtReady;
        if (!mounted.current || settled.current || moved) return;
        cameraChecked.current = true;
        const visible = regionFromBounds(northEast, southWest);
        if (regionContains(visible, startRegion)) reportRegion(visible);
        else go(startRegion, false);
      })
      .catch(() => {})
      .then(() => {
        if (mounted.current) settleCamera();
      });
  }, [reportRegion, settleCamera, go, startRegion]);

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
  // Effect: üst bileşenin fitTo çağıran effect'inden önce çalışır.
  useEffect(() => {
    const half = groupedMarkerWidth(fontScale, windowWidth) / 2;
    const points = markers?.filter((m) => m.kind) ?? [];
    // `direction`: batı ucu için -1, doğu ucu için 1.
    const overhang = (direction: 1 | -1) => {
      let edge: (typeof points)[number] | undefined;
      for (const m of points) {
        if (!edge || (m.coordinate.longitude - edge.coordinate.longitude) * direction > 0) edge = m;
      }
      const slot = edge ? groups.get(edge.id) : undefined;
      // En geniş satır koordinatın iki yanına eşit dağılır: taşma satırın yarısıdır.
      return slot ? Math.min(MARKERS_PER_ROW, slot.size) * half + MARKER_EDGE_GAP : 0;
    };
    sideOverhang.current = { left: overhang(-1), right: overhang(1) };
  }, [markers, groups, fontScale, windowWidth]);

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
        const focused = m.id === focusedMarkerId;
        if (focused && accessibilityLabel) {
          accessibilityLabel = t('points.a11yLabelSelected', { label: accessibilityLabel });
        }
        const slot = groups.get(m.id);
        return (
          <MapPointMarker
            // Görünümü etkileyen alanlar (yazı ölçeği dahil) key'de: değişince Marker yeniden
            // bağlanır ve bitmap'i yeniden çizilir (bkz. MapPointMarker).
            key={`${m.id}|${m.kind ?? ''}|${m.status ?? ''}|${accessibilityLabel ?? ''}|${fontScale}|${windowWidth}|${slot?.index ?? 0}/${slot?.size ?? 1}`}
            groupIndex={slot?.index}
            groupSize={slot?.size}
            width={slot ? groupedMarkerWidth(fontScale, windowWidth) : undefined}
            focused={focused}
            marker={m}
            accessibilityLabel={accessibilityLabel}
            kindLabel={kindLabel}
            pendingLabel={pending ? t('points.status.pending') : undefined}
            onPress={onMarkerPress}
          />
        );
      }),
    [markers, t, fontScale, windowWidth, onMarkerPress, groups, focusedMarkerId],
  );

  return (
    <View style={styles.container} testID={testID} onLayout={handleContainerLayout}>
      {/*
        Okuma sırası: harita açıklaması, denetimler, atıf, sonra harita. Etiket MapView'a/sarmalayıcıya
        verilmez (işaretçilere erişim kapanırdı); ayrı bir öğede durur. Açıklama yalnızca ekran
        okuyucu içindir: görünür metin ve zemin çizilmez (harita içeriğini örtmesin). Haritanın
        üst kenarındadır (home göstergesinin üstüne düşmesin).
      */}
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        pointerEvents="none"
        // Android boş görünümü yerleşimden atmasın (atarsa ekran okuyucu bulamaz).
        collapsable={false}
        style={[styles.caption, { top: nativeMapPadding.top }]}
        testID="map-label"
      />
      <SafeAreaView
        edges={atScreenBottom ? ['bottom'] : []}
        style={[styles.bottomArea, atScreenBottom ? null : styles.bottomAreaInner]}
        pointerEvents="box-none"
        onLayout={handleBottomAreaLayout}
        testID="map-bottom-area"
      >
        {children ? (
          <View style={styles.controls} pointerEvents="box-none">
            {children}
          </View>
        ) : null}
        <View pointerEvents="box-none" onLayout={handleInfoLayout} testID="map-info-area">
          {__DEV__ && !googleConfigured ? (
            <View style={styles.noKey} accessible accessibilityRole="alert">
              <Text maxFontSizeMultiplier={OVERLAY_MAX_FONT_SCALE} style={styles.overlayText}>
                {t('map.noKey')}
              </Text>
            </View>
          ) : null}
          <Text
            maxFontSizeMultiplier={
              atScreenBottom ? OVERLAY_MAX_FONT_SCALE : INNER_ATTRIBUTION_MAX_FONT_SCALE
            }
            style={[styles.overlayText, styles.attribution]}
          >
            {t('map.attribution')}
          </Text>
        </View>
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
        onRegionChangeStart={handleRegionChangeStart}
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
    paddingHorizontal: BOTTOM_AREA_PAD,
    paddingBottom: 8,
  },
  bottomAreaInner: {
    paddingBottom: 4,
  },
  controls: {
    alignSelf: 'flex-end',
  },
  caption: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 1,
    elevation: 1,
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
    marginLeft: GOOGLE_LOGO_WIDTH,
    textAlign: 'right',
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: colors.bg.surface,
  },
  overlayText: {
    fontSize: 14,
    color: colors.text.primary,
  },
});
